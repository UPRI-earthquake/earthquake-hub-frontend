import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { EarthquakesContext } from '@/features/map/contexts/EarthquakesContext';
import { MapViewContext } from '@/features/map/contexts/MapViewContext';
import MapView from '@/features/map/ui/components/MapView';
import RecentNearbyEQBar from '@/features/map/ui/components/floating/RecentNearbyEQBar';
import { UserLocationContext } from '@/shared/contexts/UserLocationContext';

vi.mock('@/features/map/ui/components/canvas/MapCanvas', () => ({ default: () => null }));
vi.mock('@/features/map/ui/components/floating/panels/FloatingPanels', () => ({ default: () => null }));

const earthquake = {
  publicID: 'nearby-01',
  latitude_value: 9.162,
  longitude_value: 123.188,
  magnitude_value: 4.26,
  OT: '2026-12-14T04:00:00Z',
  place: 'Ozamiz City',
};

const activeNearby = {
  info: earthquake,
  isActive: true,
  distanceKM: '111.19',
  magnitude: '4.3',
  timeLapsed: 'Just now',
  locationName: 'Ozamiz City',
};

function renderWithNearbyResult(Component, initialNearby, map = null) {
  const mapView = { mapRef: { current: map }, initializationStatus: 'ready', failedSnapshots: [] };
  const requestUserLocation = vi.fn().mockResolvedValue(undefined);
  const tree = (recentNearbyEQ) => (
    <UserLocationContext.Provider value={{ userLocation: undefined, requestUserLocation }}>
      <MapViewContext.Provider value={mapView}>
        <EarthquakesContext.Provider value={{ recentNearbyEQ }}>
          <Component />
        </EarthquakesContext.Provider>
      </MapViewContext.Provider>
    </UserLocationContext.Provider>
  );
  const view = render(tree(initialNearby));
  return { setNearby: (nearby) => view.rerender(tree(nearby)), requestUserLocation };
}

beforeEach(() => vi.setSystemTime(new Date(earthquake.OT)));
afterEach(() => vi.useRealTimers());

test('shows the processed earthquake and offers details and map navigation', () => {
  const flyTo = vi.fn();
  renderWithNearbyResult(RecentNearbyEQBar, activeNearby, { flyTo });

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
  const { setNearby } = renderWithNearbyResult(RecentNearbyEQBar, activeNearby);
  const bar = screen.getByText('RECENT NEARBY EARTHQUAKE').closest('[data-active]');
  expect(bar).toHaveAttribute('data-active', 'true');

  setNearby({ ...activeNearby, isActive: false });
  expect(bar).toBeInTheDocument();
  expect(bar).toHaveAttribute('data-active', 'false');
});

test('requests location on mount and updates the bar and map layout as results arrive and clear', () => {
  const { setNearby, requestUserLocation } = renderWithNearbyResult(MapView, { info: undefined });
  const mapShell = document.querySelector('[data-hasrne]');

  expect(mapShell).toHaveAttribute('data-hasrne', 'false');
  expect(screen.queryByText('RECENT NEARBY EARTHQUAKE')).not.toBeInTheDocument();
  expect(requestUserLocation).toHaveBeenCalledTimes(1);

  setNearby(activeNearby);
  expect(mapShell).toHaveAttribute('data-hasrne', 'true');
  expect(screen.getByText('RECENT NEARBY EARTHQUAKE')).toBeInTheDocument();

  setNearby({ info: null });
  expect(mapShell).toHaveAttribute('data-hasrne', 'false');
  expect(screen.queryByText('RECENT NEARBY EARTHQUAKE')).not.toBeInTheDocument();
  expect(requestUserLocation).toHaveBeenCalledTimes(1);
});
