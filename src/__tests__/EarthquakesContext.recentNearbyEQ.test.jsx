import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { sendAPIRequestFromReactQuery } from '@/shared/api';
import { EarthquakesProvider } from '@/features/map/contexts/EarthquakesContext';
import { MapViewContext } from '@/features/map/contexts/MapViewContext';
import EarthquakesDataHandler from '@/features/map/data/local/EarthquakesDataHandler';
import RemoteEarthquakesDataHandler from '@/features/map/data/remote/RemoteEarthquakesDataHandler';
import useEarthquakes from '@/features/map/hooks/useEarthquakes';
import useUserLocation from '@/features/map/hooks/useUserLocation';

vi.mock('@/shared/api', async (importOriginal) => ({
  ...await importOriginal(),
  sendAPIRequestFromReactQuery: vi.fn(),
}));
vi.mock('@/features/map/hooks/useUserLocation', () => ({ default: vi.fn() }));

const location = { latitude: 8.162, longitude: 123.188 };
const initialPath = '/eq-events/recent-nearby?lat=8.162&long=123.188';
const earthquake = {
  publicID: 'stream-event',
  OT: '2026-12-14T04:00:00Z',
  last_modification: '2026-12-14T04:00:01Z',
  latitude_value: 9.162,
  longitude_value: 123.188,
  magnitude_value: 4.2,
};
let queryClient;

function renderProvider(handler = new EarthquakesDataHandler()) {
  let context;
  function Probe() {
    context = useEarthquakes();
    return null;
  }
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <MapViewContext.Provider value={{ earthquakesDataHandler: handler }}>
        <EarthquakesProvider><Probe /></EarthquakesProvider>
      </MapViewContext.Provider>
    </QueryClientProvider>
  );
  const view = render(tree());
  return {
    get current() { return context; },
    handler,
    rerender: () => view.rerender(tree()),
    unmount: view.unmount,
  };
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
  useUserLocation.mockReturnValue({ userLocation: location });
  sendAPIRequestFromReactQuery.mockReset().mockResolvedValue({ payload: earthquake });
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.restoreAllMocks();
});

test('enables the nearby query when coordinates arrive and fetches for changed coordinates', async () => {
  useUserLocation.mockReturnValue({ userLocation: null });
  const view = renderProvider();
  expect(view.current.remoteRecentNearbyEQ.fetchStatus).toBe('idle');
  expect(sendAPIRequestFromReactQuery).not.toHaveBeenCalled();

  useUserLocation.mockReturnValue({ userLocation: location });
  view.rerender();
  await waitFor(() => expect(view.current.remoteRecentNearbyEQ.data).toEqual(earthquake));
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledExactlyOnceWith({
    host: 'backend',
    path: initialPath,
  });

  sendAPIRequestFromReactQuery.mockResolvedValueOnce({ status: 200 });
  useUserLocation.mockReturnValue({ userLocation: { latitude: 14.6, longitude: 121 } });
  view.rerender();
  await waitFor(() => expect(view.current.remoteRecentNearbyEQ.data).toBeNull());
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(2);
  expect(sendAPIRequestFromReactQuery).toHaveBeenLastCalledWith({
    host: 'backend',
    path: '/eq-events/recent-nearby?lat=14.6&long=121',
  });
});

test('refetches for a first-seen stream event and for a newer revision of the same public ID', async () => {
  sendAPIRequestFromReactQuery.mockResolvedValueOnce({ payload: null });
  const view = renderProvider();
  await waitFor(() => expect(view.current.remoteRecentNearbyEQ.data).toBeNull());

  act(() => view.handler.receiveEarthquakeFromStream(earthquake));
  await waitFor(() => expect(view.current.remoteRecentNearbyEQ.data).toEqual(earthquake));
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(2);

  const revision = { ...earthquake, magnitude_value: 4.8, last_modification: '2026-12-14T04:01:00Z' };
  sendAPIRequestFromReactQuery.mockResolvedValueOnce({ payload: revision });
  act(() => view.handler.receiveEarthquakeFromStream(revision));
  await waitFor(() => expect(view.current.remoteRecentNearbyEQ.data).toEqual(revision));
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(3);
  expect(sendAPIRequestFromReactQuery).toHaveBeenLastCalledWith({ host: 'backend', path: initialPath });
});

test('leaves the nearby query alone for filter changes, snapshot refreshes, and duplicate or stale stream messages', async () => {
  const fetchEarthquakes = vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes')
    .mockResolvedValue([earthquake]);
  const view = renderProvider();
  await waitFor(() => expect(view.current.remoteRecentNearbyEQ.isSuccess).toBe(true));

  act(() => view.current.updateFilters({ startDate: '2026-12-01' }, false));
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(1);
  await act(async () => { view.current.fetchEarthquakes(); });
  expect(fetchEarthquakes).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(view.current.earthquakes).toEqual([earthquake]));
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(1);

  act(() => {
    view.handler.receiveEarthquakeFromStream(earthquake);
    view.handler.receiveEarthquakeFromStream({ ...earthquake, last_modification: '2026-12-14T03:59:00Z' });
  });
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(1);
});

test('stops refetching from stream events after the provider unmounts', async () => {
  const view = renderProvider();
  await waitFor(() => expect(view.current.remoteRecentNearbyEQ.isSuccess).toBe(true));

  view.unmount();
  view.handler.receiveEarthquakeFromStream(earthquake);

  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(1);
});
