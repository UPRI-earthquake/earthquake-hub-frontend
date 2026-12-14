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
import { UserLocationContext } from '@/shared/contexts/UserLocationContext';

vi.mock('@/shared/api', async (importOriginal) => ({
  ...await importOriginal(),
  sendAPIRequestFromReactQuery: vi.fn(),
}));

const location = { latitude: 8.162, longitude: 123.188, accuracy: 10 };
const nearbyKey = ['rne', location.latitude, location.longitude];
const initialPath = '/eq-events/recent-nearby?lat=8.162&long=123.188';
const earthquake = {
  publicID: 'stream-event',
  OT: '2026-12-14T04:00:00Z',
  last_modification: '2026-12-14T04:00:01Z',
  latitude_value: 9.162,
  longitude_value: 123.188,
  magnitude_value: 4.26,
  place: 'Ozamiz City',
  text: 'Misamis Occidental',
};
let queryClient;

function renderProvider({ userLocation = location, consumers = 1 } = {}) {
  const handler = new EarthquakesDataHandler();
  const values = [];
  const requestUserLocation = vi.fn();
  function Probe({ index }) {
    values[index] = useEarthquakes();
    return null;
  }
  const tree = (currentLocation) => (
    <UserLocationContext.Provider value={{ userLocation: currentLocation, requestUserLocation }}>
      <QueryClientProvider client={queryClient}>
        <MapViewContext.Provider value={{ earthquakesDataHandler: handler }}>
          <EarthquakesProvider>
            {Array.from({ length: consumers }, (_, index) => <Probe key={index} index={index} />)}
          </EarthquakesProvider>
        </MapViewContext.Provider>
      </QueryClientProvider>
    </UserLocationContext.Provider>
  );
  const view = render(tree(userLocation));
  return {
    get current() { return values[0]; },
    values,
    handler,
    setLocation: (nextLocation) => view.rerender(tree(nextLocation)),
    unmount: view.unmount,
  };
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: Infinity } } });
  sendAPIRequestFromReactQuery.mockReset().mockResolvedValue({ payload: earthquake });
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('enables the nearby query when coordinates arrive and fetches for changed coordinates', async () => {
  const view = renderProvider({ userLocation: null });
  expect(view.current.recentNearbyEQ).toMatchObject({ info: undefined, distanceKM: null });
  expect(sendAPIRequestFromReactQuery).not.toHaveBeenCalled();

  view.setLocation(location);
  await waitFor(() => expect(view.current.recentNearbyEQ.info).toEqual(earthquake));
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledExactlyOnceWith({
    host: 'backend',
    path: initialPath,
  });

  sendAPIRequestFromReactQuery.mockResolvedValueOnce({ status: 200 });
  view.setLocation({ latitude: 14.6, longitude: 121, accuracy: 10 });
  await waitFor(() => expect(view.current.recentNearbyEQ.info).toBeNull());
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(2);
  expect(sendAPIRequestFromReactQuery).toHaveBeenLastCalledWith({
    host: 'backend',
    path: '/eq-events/recent-nearby?lat=14.6&long=121',
  });
});

test('refetches for a first-seen stream event and for a newer revision of the same public ID', async () => {
  sendAPIRequestFromReactQuery.mockResolvedValueOnce({ payload: null });
  const view = renderProvider();
  await waitFor(() => expect(view.current.recentNearbyEQ.info).toBeNull());

  act(() => view.handler.receiveEarthquakeFromStream(earthquake));
  await waitFor(() => expect(view.current.recentNearbyEQ.info).toEqual(earthquake));
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(2);

  const revision = { ...earthquake, magnitude_value: 4.8, last_modification: '2026-12-14T04:01:00Z' };
  sendAPIRequestFromReactQuery.mockResolvedValueOnce({ payload: revision });
  act(() => view.handler.receiveEarthquakeFromStream(revision));
  await waitFor(() => expect(view.current.recentNearbyEQ).toMatchObject({ info: revision, magnitude: '4.8' }));
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(3);
  expect(sendAPIRequestFromReactQuery).toHaveBeenLastCalledWith({ host: 'backend', path: initialPath });
});

test('leaves the nearby query alone for filter changes, snapshot refreshes, and duplicate or stale stream messages', async () => {
  const fetchEarthquakes = vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes')
    .mockResolvedValue([earthquake]);
  const view = renderProvider();
  await waitFor(() => expect(view.current.recentNearbyEQ.info).toEqual(earthquake));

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
  await waitFor(() => expect(view.current.recentNearbyEQ.info).toEqual(earthquake));

  view.unmount();
  view.handler.receiveEarthquakeFromStream(earthquake);

  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(1);
});

describe('processed nearby earthquake state', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(earthquake.OT));
    queryClient.setQueryDefaults(nearbyKey, { staleTime: Infinity });
  });

  test('exposes the query result with rounded distance and magnitude', () => {
    queryClient.setQueryData(nearbyKey, earthquake);
    const view = renderProvider();

    expect(view.current.recentNearbyEQ).toEqual({
      info: earthquake,
      distanceKM: '111.19',
      magnitude: '4.3',
      locationName: 'Ozamiz City',
      isActive: true,
      timeLapsed: 'Just now',
    });
  });

  test.each([
    ['Ozamiz City', 'Misamis Occidental', 'Ozamiz City'],
    ['Unavailable', 'Misamis Occidental', 'Misamis Occidental'],
    ['', 'Misamis Occidental', 'Misamis Occidental'],
    ['Unavailable', '', '<Unnamed Location>'],
    [undefined, undefined, '<Unnamed Location>'],
  ])('formats place %j and descriptive text %j as %s', (place, text, locationName) => {
    queryClient.setQueryData(nearbyKey, { ...earthquake, place, text });

    expect(renderProvider().current.recentNearbyEQ.locationName).toBe(locationName);
  });

  test('shares one activity timer across consumers and updates them on the 15-second ticks', () => {
    queryClient.setQueryData(nearbyKey, earthquake);
    const view = renderProvider({ consumers: 2 });

    expect(vi.getTimerCount()).toBe(1);
    expect(view.values[0].recentNearbyEQ).toBe(view.values[1].recentNearbyEQ);

    act(() => { vi.advanceTimersByTime(60_000); });
    expect(view.current.recentNearbyEQ.isActive).toBe(true);

    act(() => { vi.advanceTimersByTime(14_999); });
    expect(view.current.recentNearbyEQ.isActive).toBe(true);

    act(() => { vi.advanceTimersByTime(1); });
    expect(view.values.map(({ recentNearbyEQ }) => recentNearbyEQ.isActive)).toEqual([false, false]);
    expect(view.current.recentNearbyEQ.timeLapsed).toBe('Just now');

    act(() => { vi.advanceTimersByTime(45_000); });
    expect(view.values.map(({ recentNearbyEQ }) => recentNearbyEQ.timeLapsed)).toEqual([
      '2 mins ago', '2 mins ago',
    ]);
    expect(sendAPIRequestFromReactQuery).not.toHaveBeenCalled();
  });

  test('replaces the timer when the event changes and clears it on empty results and unmount', async () => {
    vi.setSystemTime(new Date('2026-12-14T04:05:00Z'));
    queryClient.setQueryData(nearbyKey, earthquake);
    const view = renderProvider();
    const setEarthquake = async (data) => {
      await act(async () => {
        queryClient.setQueryData(nearbyKey, data);
        await vi.advanceTimersByTimeAsync(0);
      });
    };

    expect(view.current.recentNearbyEQ).toMatchObject({ isActive: false, timeLapsed: '5 mins ago' });
    expect(vi.getTimerCount()).toBe(1);

    const next = { ...earthquake, publicID: 'replacement', OT: '2026-12-14T04:05:00Z' };
    await setEarthquake(next);
    expect(view.current.recentNearbyEQ).toMatchObject({ info: next, isActive: true, timeLapsed: 'Just now' });
    expect(vi.getTimerCount()).toBe(1);

    await setEarthquake(null);
    expect(view.current.recentNearbyEQ).toMatchObject({ info: null, isActive: false, timeLapsed: undefined });
    expect(vi.getTimerCount()).toBe(0);

    await setEarthquake(next);
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
