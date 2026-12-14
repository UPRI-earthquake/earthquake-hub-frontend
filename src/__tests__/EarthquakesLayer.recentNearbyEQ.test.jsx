import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { Marker } from 'leaflet';
import { LayersControl, MapContainer } from 'react-leaflet';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { vi } from 'vitest';
import { EarthquakesContext } from '@/features/map/contexts/EarthquakesContext';
import { OverlayStateContext } from '@/features/map/contexts/OverlayStateContext';
import EarthquakesLayer from '@/features/map/ui/components/canvas/overlays/layers/EarthquakesLayer';
import styles from '@/features/map/ui/styles/canvas/overlays/markers/layers/EarthquakesLayer.module.css';

vi.mock('@/features/map/ui/components/canvas/overlays/popups/EarthquakePopup', async () => {
  const { forwardRef } = await import('react');
  return { default: forwardRef(() => null) };
});

const nearby = {
  publicID: 'nearby',
  OT: '2026-12-14T04:00:00Z',
  latitude_value: 9.162,
  longitude_value: 123.188,
  magnitude_value: 4.26,
  depth_value: 10,
};
const other = { ...nearby, publicID: 'other', latitude_value: 10, magnitude_value: 5.1 };

afterEach(() => vi.useRealTimers());

test('uses one highlighted marker for the nearby event and restores its regular marker when the result clears', async () => {
  vi.setSystemTime(new Date(nearby.OT));
  const store = createStore((state = null) => state);
  const earthquakes = [nearby, other];
  const overlayState = { registerLayer: vi.fn(), unregisterLayer: vi.fn() };
  let map;

  const tree = (recentNearbyEQ) => (
    <Provider store={store}>
      <EarthquakesContext.Provider value={{
        earthquakes,
        filters: { scope: 'latest' },
        activeEarthquakes: new Set(),
        recentNearbyEQ,
      }}>
        <MapContainer center={[9, 123]} zoom={7} whenCreated={(instance) => { map = instance; }}>
          <OverlayStateContext.Provider value={overlayState}>
            <LayersControl>
              <EarthquakesLayer />
            </LayersControl>
          </OverlayStateContext.Provider>
        </MapContainer>
      </EarthquakesContext.Provider>
    </Provider>
  );
  const markers = () => {
    const result = [];
    map.eachLayer((layer) => {
      if (layer instanceof Marker) result.push(layer);
    });
    return result;
  };

  const recentNearbyEQ = { info: nearby, isActive: true, magnitude: '4.3', timeLapsed: 'Just now' };
  const { rerender } = render(tree(recentNearbyEQ));
  const tooltip = within(await screen.findByRole('tooltip'));
  expect(tooltip.getByText('M4.3')).toBeInTheDocument();
  expect(tooltip.getByText('Just now')).toBeInTheDocument();
  await screen.findByTitle(/^M5\.1/);
  const currentMarkers = markers();
  expect(currentMarkers).toHaveLength(2);
  const highlightedMarker = currentMarkers.find((marker) =>
    marker.getElement()?.classList.contains(styles.recentnearbyeqMarkerActive),
  );
  expect(highlightedMarker?.getLatLng()).toMatchObject({
    lat: nearby.latitude_value,
    lng: nearby.longitude_value,
  });
  expect(highlightedMarker.getElement()).not.toHaveAttribute('title');

  rerender(tree({ ...recentNearbyEQ, isActive: false, timeLapsed: '2 mins ago' }));
  expect(within(screen.getByRole('tooltip')).getByText('2 mins ago')).toBeInTheDocument();

  rerender(tree({ info: null }));
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  expect(await screen.findByTitle(/^M4\.3/)).toBeInTheDocument();
  expect(screen.getByTitle(/^M5\.1/)).toBeInTheDocument();
  expect(markers()).toHaveLength(2);
});
