import { devlog, devwarn } from "@/shared/utils/devlog";
import { getAPIURL } from '@/shared/api';
import { BUFFERED_STREAM_EVENT_NAMES, STREAM_EVENT_NAMES, type StreamEventName } from '../../configs/constants';
import StationsDataHandler from './StationsDataHandler';
import EarthquakesDataHandler from './EarthquakesDataHandler';
import type { StreamEarthquake } from '../../types/earthquake';

const FIRST_OPEN_TIMEOUT_MS = 15_000;

type StreamMessage = { name: StreamEventName; data: unknown };

interface DataHandlers { stations: StationsDataHandler, earthquakes: EarthquakesDataHandler }

export default class SSEStreamHandler {
  
  private eventSource: EventSource | null = null;
  private lifetime = new AbortController();
  private refreshRequested = false;
  private bufferedEvents: StreamMessage[] | null = [];

  
  private dataHandlers: DataHandlers;

  constructor(dataHandlers: DataHandlers) {
    this.dataHandlers = dataHandlers;
  }


  async initialize() {
    const url = getAPIURL("backend", "/messaging");
    const EventSourceConstructor = typeof window !== 'undefined' && 'EventSource' in window
      ? window.EventSource
      : (await import('event-source-polyfill')).EventSourcePolyfill;
    const { signal } = this.lifetime;
    if (signal.aborted) return;
    const eventSource = new EventSourceConstructor(url);
    this.eventSource = eventSource;
    
    let needsSnapshotRefresh = false;
    eventSource.addEventListener('error', () => {
      needsSnapshotRefresh = true;
      devwarn('EventSource error (may be reconnecting)');
    });
    eventSource.addEventListener('open', () => {
      if (signal.aborted || !needsSnapshotRefresh) return;
      needsSnapshotRefresh = false;
      this.refreshRequested = true;
      if (!this.bufferedEvents) void this.refreshSnapshots();
    });

    for (const name of STREAM_EVENT_NAMES) {
      eventSource.addEventListener(name, (e: MessageEvent<string>) => {
        if (signal.aborted) return;
        try {
          const data: unknown = JSON.parse(e.data);
          if (this.bufferedEvents && BUFFERED_STREAM_EVENT_NAMES.includes(name)) {
            this.bufferedEvents.push({ name, data });
          } else {
            this.handleMessage(name, data);
          }
        } catch (error) {
          devwarn('Could not parse stream event', name, error);
        }
      });
    }

    await this.waitForFirstOpen(eventSource, signal);
    if (!signal.aborted) await this.refreshSnapshots(true);
    if (!signal.aborted && needsSnapshotRefresh) throw new Error('Map event stream disconnected during startup');
  }

  private waitForFirstOpen(eventSource: EventSource, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      function finish(error?: Error) {
        clearTimeout(timeout);
        eventSource.removeEventListener('open', onOpen);
        eventSource.removeEventListener('error', onError);
        signal.removeEventListener('abort', onAbort);
        if (error) reject(error);
        else resolve();
      }

      const onOpen = () => finish();
      const onError = () => finish(new Error('Could not open map event stream'));
      const onAbort = () => finish(new Error('Map event stream closed during startup'));
      const timeout = setTimeout(() => finish(new Error('Timed out opening map event stream')), FIRST_OPEN_TIMEOUT_MS);
      eventSource.addEventListener('open', onOpen);
      eventSource.addEventListener('error', onError);
      signal.addEventListener('abort', onAbort);
    });
  }

  private async refreshSnapshots(initializing = false) {
    // Replay live updates after the snapshots so a REST response cannot overwrite them.
    const { signal } = this.lifetime;
    const bufferedEvents = this.bufferedEvents ?? [];
    this.bufferedEvents = bufferedEvents;

    do {
      this.refreshRequested = false;
      const snapshots = [
        this.dataHandlers.earthquakes.reloadEarthquakes(signal),
        this.dataHandlers.stations.reloadStations(signal),
      ];
      if (initializing) {
        await Promise.all(snapshots);
      } else {
        for (const result of await Promise.allSettled(snapshots)) {
          if (result.status === 'rejected' && !signal.aborted) {
            devwarn('Could not refresh map snapshot after reconnect', result.reason);
          }
        }
      }
      if (!signal.aborted) await this.refreshBufferedStationStatuses(bufferedEvents, signal, initializing);
    } while (this.refreshRequested && !signal.aborted);

    if (signal.aborted) return;
    this.bufferedEvents = null;
    for (const { name, data } of bufferedEvents) {
      if (signal.aborted) break;
      this.handleMessage(name, data);
    }
  }

  private async refreshBufferedStationStatuses(events: StreamMessage[], signal: AbortSignal, initializing: boolean) {
    // Some backends omit status versions from the station list. Read the version only for affected stations.
    const checkedStations = new Set<string>();
    let nextEvent = 0;
    while (nextEvent < events.length && !signal.aborted) {
      const pending = [];
      for (const { name, data } of events.slice(nextEvent)) {
        if (name !== 'STATION_STATUS') continue;
        const station = (data as { station?: unknown } | null)?.station;
        if (typeof station !== 'string' || checkedStations.has(station)) continue;
        checkedStations.add(station);
        pending.push(this.dataHandlers.stations.reloadUnversionedStationStatus(station, signal));
      }
      nextEvent = events.length;
      if (!pending.length) return;
      if (initializing) {
        await Promise.all(pending);
      } else {
        for (const result of await Promise.allSettled(pending)) {
          if (result.status === 'rejected' && !signal.aborted) {
            devwarn('Could not read station status version', result.reason);
          }
        }
      }
    }
  }

  private handleMessage(name: StreamEventName, data: unknown) {
    try {
      this.processStationStreamMessage(name, data);
    } catch (error) {
      devwarn('Could not process stream event', name, error);
    }
  }

  private processStationStreamMessage(eventName: StreamEventName, raw: unknown) {
    devlog("[STREAM] Event received: ", eventName, { raw });
    switch(eventName) {
      case "SC_PICK": {
        const { stationCode, timestamp } = raw as { stationCode: string; timestamp: string };
        this.dataHandlers.stations.receivePickFromStream(stationCode, timestamp);
        break;
      }
      case "SC_EVENT":
        this.dataHandlers.earthquakes.receiveEarthquakeFromStream(raw as StreamEarthquake);
        break;
      case "STATION_STATUS": {
        const { station, activity, status, statusSince } = raw as {
          station: string;
          activity: StationActivity;
          status: StationStatus;
          statusSince: string;
        };
        this.dataHandlers.stations.receiveStationStatusFromStream(station, activity, status, statusSince);
        break;
      }
    }
  }


  destroy() {
    // Close SSE Stream
    this.lifetime.abort();
    if (this.bufferedEvents) this.bufferedEvents.length = 0;
    this.eventSource?.close();
    this.eventSource = null;
  }
}
