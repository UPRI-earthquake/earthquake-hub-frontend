import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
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

  const tree = (data) => (
    <Provider store={store}>
      <EarthquakesContext.Provider value={{
        earthquakes,
        filters: { scope: 'latest' },
        activeEarthquakes: new Set(),
        remoteRecentNearbyEQ: { data },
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

  const { rerender } = render(tree(nearby));
  const title = 'Nearby M4.3 earthquake detected Just now';
  expect(await screen.findByTitle(title)).toHaveClass(styles.recentnearbyeqMarkerActive);
  expect(screen.getByText('M4.3')).toBeInTheDocument();
  expect(screen.getByText('Just now')).toBeInTheDocument();
  await waitFor(() => expect(markers().map((marker) => marker.options.title)).toEqual(
    expect.arrayContaining([title, expect.stringMatching(/^M5\.1/)]),
  ));
  expect(markers()).toHaveLength(2);
  expect(markers().find((marker) => marker.options.title === title).getLatLng()).toMatchObject({
    lat: 9.162,
    lng: 123.188,
  });

  rerender(tree(null));
  expect(screen.queryByTitle(title)).not.toBeInTheDocument();
  expect(markers().map((marker) => marker.options.title)).toEqual(
    expect.arrayContaining([expect.stringMatching(/^M4\.3/), expect.stringMatching(/^M5\.1/)]),
  );
  expect(markers()).toHaveLength(2);
});
