import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { vi } from 'vitest';
import { EarthquakesContext } from '@/features/map/contexts/EarthquakesContext';
import useRecentNearbyEQ from '@/features/map/hooks/useRecentNearbyEQ';
import useUserLocation from '@/features/map/hooks/useUserLocation';

vi.mock('@/features/map/hooks/useUserLocation', () => ({ default: vi.fn() }));

const earthquake = {
  publicID: 'nearby-event',
  latitude_value: 9.162,
  longitude_value: 123.188,
  magnitude_value: 4.26,
  OT: '2026-12-14T04:00:00Z',
  place: 'Ozamiz City',
  text: 'Misamis Occidental',
};

function renderRecentNearbyEQ(initialEarthquake) {
  let current;
  function Probe() {
    current = useRecentNearbyEQ();
    return null;
  }
  const tree = (data) => (
    <EarthquakesContext.Provider value={{ remoteRecentNearbyEQ: { data } }}>
      <Probe />
    </EarthquakesContext.Provider>
  );
  const view = render(tree(initialEarthquake));
  return {
    get current() { return current; },
    setEarthquake: (data) => view.rerender(tree(data)),
    unmount: view.unmount,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(earthquake.OT));
  useUserLocation.mockReturnValue({ userLocation: { latitude: 8.162, longitude: 123.188 } });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test('exposes the query result with rounded distance and magnitude', () => {
  const { current } = renderRecentNearbyEQ(earthquake);

  expect(current).toEqual({
    earthquake,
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
  expect(renderRecentNearbyEQ({ ...earthquake, place, text }).current.locationName).toBe(locationName);
});

test('leaves the distance unset when the user location is unavailable', () => {
  useUserLocation.mockReturnValue({ userLocation: null });

  expect(renderRecentNearbyEQ(earthquake).current.distanceKM).toBeNull();
});

test('updates activity and elapsed time on the 15-second ticks', () => {
  const result = renderRecentNearbyEQ(earthquake);

  act(() => { vi.advanceTimersByTime(60_000); });
  expect(result.current.isActive).toBe(true);

  act(() => { vi.advanceTimersByTime(14_999); });
  expect(result.current.isActive).toBe(true);

  act(() => { vi.advanceTimersByTime(1); });
  expect(result.current.isActive).toBe(false);
  expect(result.current.timeLapsed).toBe('Just now');

  act(() => { vi.advanceTimersByTime(45_000); });
  expect(result.current.timeLapsed).toBe('2 mins ago');
});

test('replaces the timer when the event changes and clears it when the result is empty', () => {
  vi.setSystemTime(new Date('2026-12-14T04:05:00Z'));
  const result = renderRecentNearbyEQ(earthquake);
  expect(result.current).toMatchObject({ isActive: false, timeLapsed: '5 mins ago' });
  expect(vi.getTimerCount()).toBe(1);

  const next = { ...earthquake, publicID: 'replacement', OT: '2026-12-14T04:05:00Z' };
  result.setEarthquake(next);
  expect(result.current).toMatchObject({ earthquake: next, isActive: true, timeLapsed: 'Just now' });
  expect(vi.getTimerCount()).toBe(1);

  result.setEarthquake(null);
  expect(result.current).toMatchObject({ earthquake: null, isActive: false, timeLapsed: undefined });
  expect(vi.getTimerCount()).toBe(0);

  result.setEarthquake(next);
  expect(vi.getTimerCount()).toBe(1);
  result.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
