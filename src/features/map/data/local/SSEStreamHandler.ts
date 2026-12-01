import { devlog, devwarn } from "@/shared/utils/devlog";
import { getAPIURL } from '@/shared/api';
import { BUFFERED_STREAM_EVENT_NAMES, STREAM_EVENT_NAMES, type StreamEventName } from '../../configs/constants';
import StationsDataHandler from './StationsDataHandler';
import EarthquakesDataHandler from './EarthquakesDataHandler';
import type { StreamEarthquake } from '../../types/earthquake';

type StreamMessage = { name: StreamEventName; data: string };

interface DataHandlers { stations: StationsDataHandler, earthquakes: EarthquakesDataHandler }

export default class SSEStreamHandler {
  
  private eventSource: EventSource | null = null;
  private isSSEStreamStopped: boolean = false;
  private refreshRequested = false;
  private bufferedEvents: StreamMessage[] | null = null;

  
  private dataHandlers: DataHandlers;

  constructor(dataHandlers: DataHandlers) {
    this.dataHandlers = dataHandlers;
    
    // For streamed events
    this.startSSEStream();
  }


  private async startSSEStream() {
    const url = getAPIURL("backend", "/messaging");
    if (typeof window !== 'undefined' && 'EventSource' in window) {
      this.eventSource = new window.EventSource(url);
    } else {
      // Lazy-load the polyfill only for browsers wit`hout EventSource
      const { EventSourcePolyfill } = await import('event-source-polyfill');
      if (this.isSSEStreamStopped) return; // unbound before polyfill loaded
      this.eventSource = new EventSourcePolyfill(url);
    }
    
    let needsSnapshotRefresh = false;
    this.eventSource.addEventListener('error', () => {
      needsSnapshotRefresh = true;
      devwarn('EventSource error (may be reconnecting)');
    });
    this.eventSource.addEventListener('open', () => {
      if (this.isSSEStreamStopped || !needsSnapshotRefresh) return;
      needsSnapshotRefresh = false;
      this.refreshRequested = true;
      if (!this.bufferedEvents) void this.refreshSnapshots();
    });

    for (const name of STREAM_EVENT_NAMES) {
      this.eventSource.addEventListener(name, (e: MessageEvent<string>) => {
        if (this.isSSEStreamStopped) return;
        if (this.bufferedEvents && BUFFERED_STREAM_EVENT_NAMES.includes(name)) {
          this.bufferedEvents.push({ name, data: e.data });
        } else {
          this.handleMessage(name, e.data);
        }
      });
    }
  }

  private async refreshSnapshots() {
    // Replay live updates after the snapshots so a REST response cannot overwrite them.
    const bufferedEvents: StreamMessage[] = [];
    this.bufferedEvents = bufferedEvents;

    while (this.refreshRequested && !this.isSSEStreamStopped) {
      this.refreshRequested = false;
      const results = await Promise.allSettled([
        this.dataHandlers.earthquakes.reloadEarthquakes(),
        this.dataHandlers.stations.reloadStations(),
      ]);
      for (const result of results) {
        if (result.status === 'rejected') devwarn('Could not refresh map snapshot after reconnect', result.reason);
      }
    }

    this.bufferedEvents = null;
    if (this.isSSEStreamStopped) return;
    for (const { name, data } of bufferedEvents) this.handleMessage(name, data);
  }

  private handleMessage(name: StreamEventName, data: string) {
    try {
      this.processStationStreamMessage(name, JSON.parse(data));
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
    this.isSSEStreamStopped = true;
    if (this.bufferedEvents) this.bufferedEvents.length = 0;
    this.eventSource?.close();
  }
}
