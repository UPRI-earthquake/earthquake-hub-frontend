import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { MapViewProvider } from '@/features/map/contexts/MapViewContext';
import RemoteEarthquakesDataHandler from '@/features/map/data/remote/RemoteEarthquakesDataHandler';
import RemoteStationsDataHandler from '@/features/map/data/remote/RemoteStationsDataHandler';
import useMapView from '@/features/map/hooks/useMapView';
import MapView from '@/features/map/ui/components/MapView';

vi.mock('@/features/map/ui/components/canvas/MapCanvas', () => ({ default: () => null }));
vi.mock('@/features/map/ui/components/floating/panels/FloatingPanels', () => ({
  default: () => <div data-testid="floating-panels" />,
}));

function BasemapControl() {
  const { activeBase, setActiveBase } = useMapView();
  return <button onClick={() => setActiveBase('default')}>{activeBase}</button>;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('keeps one stream and interval across a basemap change and disposes both on unmount', async () => {
  vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes').mockResolvedValue([]);
  vi.spyOn(RemoteStationsDataHandler.prototype, 'fetchAllStations').mockResolvedValue([]);

  const close = vi.fn();
  const EventSource = vi.fn(function () {
    this.addEventListener = vi.fn();
    this.close = close;
  });
  vi.stubGlobal('EventSource', EventSource);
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
  await act(async () => {});

  expect(EventSource).toHaveBeenCalledTimes(1);
  expect(setIntervalSpy).toHaveBeenCalledTimes(1);
  const interval = setIntervalSpy.mock.results[0].value;

  fireEvent.click(screen.getByRole('button', { name: 'satellite' }));
  expect(screen.getByRole('button', { name: 'default' })).toBeInTheDocument();
  expect(EventSource).toHaveBeenCalledTimes(1);
  expect(setIntervalSpy).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
  expect(clearIntervalSpy).not.toHaveBeenCalledWith(interval);

  unmount();
  expect(close).toHaveBeenCalledTimes(1);
  expect(clearIntervalSpy).toHaveBeenCalledWith(interval);
});

test.each(['earthquake', 'station'])('retries map initialization after the %s snapshot fails', async (failedSnapshot) => {
  const fetchEarthquakes = vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes').mockResolvedValue([]);
  const fetchStations = vi.spyOn(RemoteStationsDataHandler.prototype, 'fetchAllStations').mockResolvedValue([]);
  const networkError = new Error('Network unavailable');
  if (failedSnapshot === 'earthquake') {
    fetchEarthquakes.mockRejectedValueOnce(networkError);
  } else {
    fetchEarthquakes.mockResolvedValueOnce([]);
    fetchStations.mockRejectedValueOnce(networkError);
  }
  let finishRetry;
  const retrySnapshot = new Promise((resolve) => { finishRetry = resolve; });
  fetchEarthquakes.mockReturnValueOnce(retrySnapshot);

  const EventSource = vi.fn(function () {
    this.addEventListener = vi.fn();
    this.close = vi.fn();
  });
  vi.stubGlobal('EventSource', EventSource);

  const client = new QueryClient({ defaultOptions: { queries: { cacheTime: Infinity } } });
  render(<QueryClientProvider client={client}><MapViewProvider><MapView /></MapViewProvider></QueryClientProvider>);

  expect(await screen.findByRole('status')).toHaveTextContent('Unable to load map data.');
  expect(screen.getByTestId('floating-panels').nextElementSibling).toBe(screen.getByRole('status'));
  expect(EventSource).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Retrying map data');
  await act(async () => { finishRetry([]); });

  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(fetchEarthquakes).toHaveBeenCalledTimes(2);
  expect(fetchStations).toHaveBeenCalledTimes(failedSnapshot === 'station' ? 2 : 1);
  expect(EventSource).toHaveBeenCalledTimes(1);
});

test('refreshes both snapshots on reconnect and preserves live events on the same stream', async () => {
  const fetchEarthquakes = vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes').mockResolvedValue([]);
  const fetchStations = vi.spyOn(RemoteStationsDataHandler.prototype, 'fetchAllStations').mockResolvedValue([]);
  const eventSource = new EventTarget();
  const close = vi.fn();
  Object.assign(eventSource, { close });
  const EventSource = vi.fn(function () { return eventSource; });
  vi.stubGlobal('EventSource', EventSource);

  let earthquakesDataHandler;
  function ReadMapHandlers() {
    earthquakesDataHandler = useMapView().earthquakesDataHandler;
    return null;
  }

  const client = new QueryClient({ defaultOptions: { queries: { cacheTime: Infinity } } });
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <MapViewProvider><ReadMapHandlers /></MapViewProvider>
    </QueryClientProvider>,
  );
  await act(async () => {});

  eventSource.dispatchEvent(new Event('open'));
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
  eventSource.dispatchEvent(new MessageEvent('SC_EVENT', { data: JSON.stringify(liveEarthquake) }));
  expect(earthquakesDataHandler.getEarthquakes()).toEqual([]);
  const missedEarthquake = { publicID: 'missed', last_modification: '2026-12-01T00:00:00Z' };
  await act(async () => { finishRefresh([missedEarthquake]); });

  expect(earthquakesDataHandler.getEarthquakes()).toEqual([missedEarthquake, liveEarthquake]);
  expect(EventSource).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();
  unmount();
  expect(close).toHaveBeenCalledTimes(1);
});
