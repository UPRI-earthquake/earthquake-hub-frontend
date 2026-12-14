import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { EarthquakesContext } from '@/features/map/contexts/EarthquakesContext';
import { MapViewContext } from '@/features/map/contexts/MapViewContext';
import MapView from '@/features/map/ui/components/MapView';
import RecentNearbyEQBar from '@/features/map/ui/components/floating/RecentNearbyEQBar';

vi.mock('@/features/map/ui/components/canvas/MapCanvas', () => ({ default: () => null }));
vi.mock('@/features/map/ui/components/floating/panels/FloatingPanels', () => ({ default: () => null }));
vi.mock('@/features/map/hooks/useUserLocation', () => ({
  default: () => ({ userLocation: { latitude: 8.162, longitude: 123.188 } }),
}));

const earthquake = {
  publicID: 'nearby-01',
  latitude_value: 9.162,
  longitude_value: 123.188,
  magnitude_value: 4.26,
  OT: '2026-12-14T04:00:00Z',
  place: 'Ozamiz City',
};

function renderWithNearbyResult(Component, initialEarthquake, map = null) {
  const mapView = { mapRef: { current: map }, initializationStatus: 'ready', failedSnapshots: [] };
  const tree = (data) => (
    <MapViewContext.Provider value={mapView}>
      <EarthquakesContext.Provider value={{ remoteRecentNearbyEQ: { data } }}>
        <Component />
      </EarthquakesContext.Provider>
    </MapViewContext.Provider>
  );
  const view = render(tree(initialEarthquake));
  return { setEarthquake: (data) => view.rerender(tree(data)) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(earthquake.OT));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test('shows the processed earthquake and offers details and map navigation', () => {
  const flyTo = vi.fn();
  renderWithNearbyResult(RecentNearbyEQBar, earthquake, { flyTo });

  expect(screen.getByText('RECENT NEARBY EARTHQUAKE')).toBeInTheDocument();
  expect(screen.getByText('Ozamiz City')).toBeInTheDocument();
  expect(screen.getByText('~111.19km away')).toBeInTheDocument();
  expect(screen.getByText('M4.3')).toBeInTheDocument();
  expect(screen.getByText('Today, 12:00PM')).toBeInTheDocument();
  expect(screen.getByText('Just now')).toBeInTheDocument();
  const details = screen.getByRole('link', { name: 'View details' });
  expect(details).toHaveAttribute('href', '/earthquake-detail?id=nearby-01');
  expect(details).toHaveAttribute('target', '_blank');

  fireEvent.click(screen.getByRole('button', { name: 'Locate in Map' }));
  expect(flyTo).toHaveBeenCalledExactlyOnceWith([9.162, 123.188], 11);
});

test('keeps the bar visible after its active animation ends', () => {
  renderWithNearbyResult(RecentNearbyEQBar, earthquake);
  const bar = screen.getByText('RECENT NEARBY EARTHQUAKE').closest('[data-active]');
  expect(bar).toHaveAttribute('data-active', 'true');

  act(() => { vi.advanceTimersByTime(75_000); });
  expect(bar).toBeInTheDocument();
  expect(bar).toHaveAttribute('data-active', 'false');
});

test('shows and removes the bar and map layout flag as results arrive and clear', () => {
  const { setEarthquake } = renderWithNearbyResult(MapView, undefined);
  const mapShell = document.querySelector('[data-hasrne]');

  expect(mapShell).toHaveAttribute('data-hasrne', 'false');
  expect(screen.queryByText('RECENT NEARBY EARTHQUAKE')).not.toBeInTheDocument();

  setEarthquake(earthquake);
  expect(mapShell).toHaveAttribute('data-hasrne', 'true');
  expect(screen.getByText('RECENT NEARBY EARTHQUAKE')).toBeInTheDocument();

  setEarthquake(null);
  expect(mapShell).toHaveAttribute('data-hasrne', 'false');
  expect(screen.queryByText('RECENT NEARBY EARTHQUAKE')).not.toBeInTheDocument();
});
