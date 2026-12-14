import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render as renderUI, screen, waitFor } from '@testing-library/react';
import { Map as LeafletMap, Marker } from 'leaflet';
import { MapContainer } from 'react-leaflet';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { vi } from 'vitest';
import { sendAPIRequestFromReactQuery } from '@/shared/api';
import { MapViewProvider } from '@/features/map/contexts/MapViewContext';
import RemoteEarthquakesDataHandler from '@/features/map/data/remote/RemoteEarthquakesDataHandler';
import RemoteStationsDataHandler from '@/features/map/data/remote/RemoteStationsDataHandler';
import useMapView from '@/features/map/hooks/useMapView';
import MapView from '@/features/map/ui/components/MapView';
import StationMarkers from '@/features/map/ui/components/canvas/overlays/markers/StationMarkers';
import StationsPanel from '@/features/map/ui/components/floating/panels/stations/StationsPanel';
import markerStyles from '@/features/map/ui/styles/canvas/overlays/markers/StationMarkerItem.module.css';
import { UserLocationContext } from '@/shared/contexts/UserLocationContext';

vi.mock('@/shared/api', async (importOriginal) => ({
  ...await importOriginal(),
  sendAPIRequestFromReactQuery: vi.fn(),
}));
vi.mock('@/features/map/ui/components/canvas/MapCanvas', () => ({ default: () => null }));
vi.mock('@/features/map/ui/components/floating/panels/FloatingPanels', () => ({
  default: () => <div data-testid="floating-panels" />,
}));

function render(ui) {
  const value = { userLocation: undefined, requestUserLocation: vi.fn().mockResolvedValue(undefined) };
  return renderUI(ui, {
    wrapper: ({ children }) => <UserLocationContext.Provider value={value}>{children}</UserLocationContext.Provider>,
  });
}

function BasemapControl() {
  const { activeBase, setActiveBase } = useMapView();
  return <button onClick={() => setActiveBase('default')}>{activeBase}</button>;
}

function mockEventSource() {
  const streams = [];
  const EventSource = vi.fn(function () {
    const stream = Object.assign(new EventTarget(), { close: vi.fn() });
    streams.push(stream);
    return stream;
  });
  vi.stubGlobal('EventSource', EventSource);
  return { EventSource, streams };
}

function sendStreamEvent(stream, name, data) {
  stream.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data) }));
}

beforeEach(() => {
  sendAPIRequestFromReactQuery.mockResolvedValue({ payload: null });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('keeps one stream and interval across a basemap change and disposes both on unmount', async () => {
  vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes').mockResolvedValue([]);
  vi.spyOn(RemoteStationsDataHandler.prototype, 'fetchAllStations').mockResolvedValue([]);

  const { EventSource, streams } = mockEventSource();
  const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
  const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

  const queryClient = new QueryClient({ defaultOptions: { queries: { cacheTime: Infinity } } });
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <MapViewProvider>
        <BasemapControl />
      </MapViewProvider>
    </QueryClientProvider>,
  );
  const [stream] = streams;
  await act(async () => { stream.dispatchEvent(new Event('open')); });

  expect(EventSource).toHaveBeenCalledTimes(1);
  expect(setIntervalSpy).toHaveBeenCalledTimes(1);
  const interval = setIntervalSpy.mock.results[0].value;

  fireEvent.click(screen.getByRole('button', { name: 'satellite' }));
  expect(screen.getByRole('button', { name: 'default' })).toBeInTheDocument();
  expect(EventSource).toHaveBeenCalledTimes(1);
  expect(setIntervalSpy).toHaveBeenCalledTimes(1);
  expect(stream.close).not.toHaveBeenCalled();
  expect(clearIntervalSpy).not.toHaveBeenCalledWith(interval);

  unmount();
  expect(stream.close).toHaveBeenCalledTimes(1);
  expect(clearIntervalSpy).toHaveBeenCalledWith(interval);
});

test.each(['earthquake', 'station'])('retries map initialization after a %s failure', async (failure) => {
  const fetchEarthquakes = vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes').mockResolvedValue([]);
  const fetchStations = vi.spyOn(RemoteStationsDataHandler.prototype, 'fetchAllStations').mockResolvedValue([]);
  const networkError = new Error('Network unavailable');
  if (failure === 'earthquake') {
    fetchEarthquakes.mockRejectedValueOnce(networkError);
  } else if (failure === 'station') {
    fetchEarthquakes.mockResolvedValueOnce([]);
    fetchStations.mockRejectedValueOnce(networkError);
  }
  let finishRetry;
  const retrySnapshot = new Promise((resolve) => { finishRetry = resolve; });
  fetchEarthquakes.mockReturnValueOnce(retrySnapshot);

  const { EventSource, streams } = mockEventSource();

  const client = new QueryClient({ defaultOptions: { queries: { cacheTime: Infinity } } });
  render(<QueryClientProvider client={client}><MapViewProvider><MapView /></MapViewProvider></QueryClientProvider>);
  const [failedStream] = streams;
  await act(async () => {
    failedStream.dispatchEvent(new Event('open'));
  });

  expect(await screen.findByRole('status')).toHaveTextContent('Unable to load map data.');
  expect(screen.getByTestId('floating-panels').nextElementSibling).toBe(screen.getByRole('status'));
  expect(failedStream.close).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Retrying map data');
  const retryStream = streams[1];
  await act(async () => {
    retryStream.dispatchEvent(new Event('open'));
    finishRetry([]);
  });

  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(fetchEarthquakes).toHaveBeenCalledTimes(2);
  expect(fetchStations).toHaveBeenCalledTimes(2);
  expect(EventSource).toHaveBeenCalledTimes(2);
  expect(retryStream.close).not.toHaveBeenCalled();
});

test('loads REST snapshots while SSE is offline and reconciles on first connection', async () => {
  const fetchEvents = vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes')
    .mockResolvedValueOnce([{ publicID: 'cached' }]).mockResolvedValueOnce([{ publicID: 'new' }]);
  const fetchStations = vi.spyOn(RemoteStationsDataHandler.prototype, 'fetchAllStations').mockResolvedValue([]);
  const { streams } = mockEventSource();
  let map;
  function Monitor() { map = useMapView(); return <MapView />; }
  render(<QueryClientProvider client={new QueryClient()}><MapViewProvider><Monitor /></MapViewProvider></QueryClientProvider>);
  await act(async () => { streams[0].dispatchEvent(new Event('error')); });
  expect(map.earthquakesDataHandler.getEarthquakes()).toEqual([{ publicID: 'cached' }]);
  expect(screen.getByRole('status')).toHaveTextContent('Live updates are disconnected');
  expect(streams[0].close).not.toHaveBeenCalled();
  await act(async () => { streams[0].dispatchEvent(new Event('open')); });
  expect(fetchEvents).toHaveBeenCalledTimes(2);
  expect(fetchStations).toHaveBeenCalledTimes(2);
  expect(map.earthquakesDataHandler.getEarthquakes()).toEqual([{ publicID: 'new' }]);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

test('initializes from a post-open snapshot and merges updates received while stations load', async () => {
  const beforeOpen = { publicID: 'before-open', last_modification: '2026-12-01T01:00:00.000Z' };
  const duringLoad = { publicID: 'during-load', last_modification: '2026-12-01T02:00:00.000Z' };
  const savedEarthquakes = [];
  const fetchEarthquakes = vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes')
    .mockImplementation(async () => [...savedEarthquakes]);
  let finishStations;
  const stationSnapshot = new Promise((resolve) => { finishStations = resolve; });
  const fetchStations = vi.spyOn(RemoteStationsDataHandler.prototype, 'fetchAllStations')
    .mockReturnValue(stationSnapshot);
  const fetchStatus = vi.spyOn(RemoteStationsDataHandler.prototype, 'getStationStatus').mockResolvedValue({
    activity: 'active', status: 'Streaming', statusSince: '2026-12-01T02:00:00.000Z',
  });
  const { EventSource, streams } = mockEventSource();

  let mapView;
  function ReadMapView() {
    mapView = useMapView();
    return null;
  }

  const client = new QueryClient({ defaultOptions: { queries: { cacheTime: Infinity } } });
  render(<QueryClientProvider client={client}><MapViewProvider><ReadMapView /></MapViewProvider></QueryClientProvider>);

  expect(fetchEarthquakes).not.toHaveBeenCalled();
  expect(fetchStations).not.toHaveBeenCalled();
  // The backend saves this earthquake before subscription, so only REST can supply it.
  savedEarthquakes.push(beforeOpen);
  const [stream] = streams;
  await act(async () => { stream.dispatchEvent(new Event('open')); });
  expect(fetchStations).toHaveBeenCalledTimes(1);
  expect(mapView.earthquakesDataHandler.getEarthquakes()).toEqual([beforeOpen]);
  expect(mapView.initializationStatus).toBe('loading');

  sendStreamEvent(stream, 'SC_EVENT', duringLoad);
  sendStreamEvent(stream, 'SC_EVENT', { ...beforeOpen, last_modification: '2026-12-01T01:30:00+01:00' });
  sendStreamEvent(stream, 'STATION_STATUS', {
    station: 'FRESH', activity: 'active', status: 'Streaming', statusSince: '2026-12-01T03:00:00Z',
  });
  sendStreamEvent(stream, 'STATION_STATUS', {
    station: 'STALE', activity: 'inactive', status: 'Not Streaming', statusSince: '2026-12-01T01:00:00Z',
  });
  expect(mapView.earthquakesDataHandler.getEarthquakes()).toEqual([beforeOpen]);

  await act(async () => {
    finishStations([
      { code: 'FRESH', network: 'AM', activity: 'inactive', statusSince: '2026-12-01T02:00:00Z' },
      { code: 'STALE', network: 'AM', activity: 'active' },
    ]);
  });

  expect(mapView.initializationStatus).toBe('ready');
  expect(mapView.earthquakesDataHandler.getEarthquakes()).toEqual([beforeOpen, duringLoad]);
  expect(mapView.stationsDataHandler.getStation('FRESH').activity).toBe('active');
  expect(mapView.stationsDataHandler.getStation('STALE')).toMatchObject({
    activity: 'active', statusSince: '2026-12-01T02:00:00.000Z',
  });
  expect(fetchStatus).toHaveBeenCalledTimes(1);
  expect(fetchStatus).toHaveBeenCalledWith('STALE', 'AM', expect.any(AbortSignal));
  expect(fetchEarthquakes).toHaveBeenCalledTimes(1);
  expect(EventSource).toHaveBeenCalledTimes(1);
});

test('ignores an unfinished snapshot from a failed attempt after retry', async () => {
  let finishFailedSnapshot;
  const failedSnapshot = new Promise((resolve) => { finishFailedSnapshot = resolve; });
  const fetchEarthquakes = vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes')
    .mockReturnValueOnce(failedSnapshot).mockResolvedValue([]);
  vi.spyOn(RemoteStationsDataHandler.prototype, 'fetchAllStations')
    .mockRejectedValueOnce(new Error('Network unavailable')).mockResolvedValue([]);
  const { streams } = mockEventSource();

  let mapView;
  function ReadMapView() {
    mapView = useMapView();
    return null;
  }

  const client = new QueryClient({ defaultOptions: { queries: { cacheTime: Infinity } } });
  render(<QueryClientProvider client={client}><MapViewProvider><ReadMapView /></MapViewProvider></QueryClientProvider>);
  await act(async () => { streams[0].dispatchEvent(new Event('open')); });
  expect(mapView.initializationStatus).toBe('error');
  expect(fetchEarthquakes.mock.calls[0][1].aborted).toBe(true);
  expect(streams[0].close).toHaveBeenCalledTimes(1);

  act(() => { mapView.retryInitialization(); });
  await act(async () => { streams[1].dispatchEvent(new Event('open')); });
  expect(mapView.initializationStatus).toBe('ready');

  await act(async () => { finishFailedSnapshot([{ publicID: 'cancelled' }]); });
  expect(mapView.earthquakesDataHandler.getEarthquakes()).toEqual([]);
});

test.each(['manual', 'automatic'])('recovers a failed snapshot with %s retry and preserves live events', async (mode) => {
  const fetchEarthquakes = vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes').mockResolvedValue([]);
  const fetchStations = vi.spyOn(RemoteStationsDataHandler.prototype, 'fetchAllStations').mockResolvedValue([]);
  const { EventSource, streams } = mockEventSource();

  let earthquakesDataHandler;
  let recovery;
  function ReadMapHandlers() {
    recovery = useMapView();
    earthquakesDataHandler = recovery.earthquakesDataHandler;
    return null;
  }

  const client = new QueryClient({ defaultOptions: { queries: { cacheTime: Infinity } } });
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <MapViewProvider><ReadMapHandlers /></MapViewProvider>
    </QueryClientProvider>,
  );
  const [eventSource] = streams;
  await act(async () => { eventSource.dispatchEvent(new Event('open')); });
  eventSource.dispatchEvent(new Event('error'));
  expect(fetchEarthquakes).toHaveBeenCalledTimes(1);
  expect(fetchStations).toHaveBeenCalledTimes(1);

  let finishRefresh;
  const refresh = new Promise((resolve) => { finishRefresh = resolve; });
  fetchEarthquakes.mockReturnValueOnce(refresh);
  fetchStations.mockRejectedValueOnce(new Error('Station snapshot unavailable'));
  act(() => { eventSource.dispatchEvent(new Event('open')); });
  expect(fetchEarthquakes).toHaveBeenCalledTimes(2);
  expect(fetchStations).toHaveBeenCalledTimes(2);

  const liveEarthquake = { publicID: 'live', last_modification: '2026-12-01T01:00:00Z' };
  sendStreamEvent(eventSource, 'SC_EVENT', liveEarthquake);
  expect(earthquakesDataHandler.getEarthquakes()).toEqual([]);
  const missedEarthquake = { publicID: 'missed', last_modification: '2026-12-01T00:00:00Z' };
  await act(async () => { finishRefresh([missedEarthquake]); });

  expect(earthquakesDataHandler.getEarthquakes()).toEqual([missedEarthquake, liveEarthquake]);
  expect(EventSource).toHaveBeenCalledTimes(1);
  expect(recovery.failedSnapshots).toEqual(['stations']);
  fetchStations.mockResolvedValueOnce([{ code: 'MISSED', activity: 'inactive' }]);
  if (mode === 'manual') await act(async () => { recovery.retrySnapshots(); });
  await waitFor(() => expect(recovery.failedSnapshots).toEqual([]), { timeout: 3000 });
  expect(fetchStations).toHaveBeenCalledTimes(3);
  expect(fetchEarthquakes).toHaveBeenCalledTimes(2);
  expect(recovery.stationsDataHandler.getStation('MISSED').activity).toBe('inactive');
  expect(recovery.failedSnapshots).toEqual([]);
  expect(earthquakesDataHandler.getEarthquakes()).toEqual([missedEarthquake, liveEarthquake]);
  expect(eventSource.close).not.toHaveBeenCalled();
  unmount();
  expect(eventSource.close).toHaveBeenCalledTimes(1);
});

test('updates the mounted station marker, popup, and fly-to from the reconnect snapshot under All', async () => {
  const initialStation = {
    code: 'RTEST', network: 'AM', latitude: 14.5, longitude: 121.1,
    activity: 'active', status: 'Streaming',
  };
  const refreshedStation = {
    ...initialStation, latitude: 15.2, longitude: 120.6,
    activity: 'inactive', status: 'Not Streaming',
  };
  vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes').mockResolvedValue([]);
  const fetchStations = vi.spyOn(RemoteStationsDataHandler.prototype, 'fetchAllStations')
    .mockResolvedValueOnce([initialStation]).mockResolvedValueOnce([refreshedStation]);
  vi.spyOn(RemoteStationsDataHandler.prototype, 'getStationStatus').mockResolvedValue(null);
  const { streams } = mockEventSource();
  // Keep the popup's waveform socket offline while exercising the real popup.
  vi.stubGlobal('WebSocket', vi.fn(function () { this.close = vi.fn(); }));
  const flyTo = vi.spyOn(LeafletMap.prototype, 'flyTo').mockReturnThis();

  const client = new QueryClient({ defaultOptions: { queries: { cacheTime: Infinity } } });
  let map;
  render(
    <Provider store={createStore((state = null) => state)}>
      <QueryClientProvider client={client}>
        <MapViewProvider>
          <StationsPanel />
          <MapContainer center={[14.5, 121.1]} zoom={6} whenCreated={(instance) => { map = instance; }}>
            <StationMarkers />
          </MapContainer>
        </MapViewProvider>
      </QueryClientProvider>
    </Provider>,
  );

  const [stream] = streams;
  await act(async () => { stream.dispatchEvent(new Event('open')); });
  const allFilter = screen.getByRole('button', { name: /^All/ });
  fireEvent.click(allFilter);
  expect(allFilter).toHaveAttribute('aria-pressed', 'true');

  let marker;
  map.eachLayer((layer) => { if (layer instanceof Marker) marker = layer; });
  const icon = marker.getElement();
  expect(icon).not.toHaveClass(markerStyles.offline);
  const initialIconColor = icon.querySelector('stop').getAttribute('stop-color');
  act(() => { marker.openPopup(); });
  const popup = marker.getPopup().getElement();
  expect(popup).toHaveTextContent('Streaming');
  expect(flyTo).toHaveBeenCalledWith([initialStation.latitude, initialStation.longitude], 9);

  // Reopen the SSE connection without delivering a station status message.
  await act(async () => {
    stream.dispatchEvent(new Event('error'));
    stream.dispatchEvent(new Event('open'));
  });

  expect(fetchStations).toHaveBeenCalledTimes(2);
  expect(allFilter).toHaveAttribute('aria-pressed', 'true');
  expect(map.hasLayer(marker)).toBe(true);
  expect(marker.getLatLng()).toMatchObject({ lat: refreshedStation.latitude, lng: refreshedStation.longitude });
  expect(icon).toHaveClass(markerStyles.offline);
  expect(icon.querySelector('stop')).not.toHaveAttribute('stop-color', initialIconColor);
  expect(popup).toBeInTheDocument();
  expect(popup).toHaveTextContent('Not Streaming');

  flyTo.mockClear();
  act(() => { marker.closePopup().openPopup(); });
  expect(flyTo).toHaveBeenCalledWith([refreshedStation.latitude, refreshedStation.longitude], 9);
});
