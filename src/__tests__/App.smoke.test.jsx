import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import App from '../App';

vi.mock('../pages/MapPage', async () => {
  const { default: useUserLocation } = await import('@/shared/hooks/useUserLocation');

  function LocationStatus() {
    const { userLocation } = useUserLocation();
    return <output>{userLocation ? `${userLocation.latitude}, ${userLocation.longitude}` : 'Location pending'}</output>;
  }

  return {
    default: function MapRoute() {
      const { requestUserLocation } = useUserLocation();
      return <>
        <button onClick={requestUserLocation}>Request location</button>
        <LocationStatus />
      </>;
    },
  };
});
vi.mock('../pages/EarthquakeDetailsPage', () => ({ default: () => null }));
vi.mock('@/shared/services/account/data', () => ({
  default: () => ({ data: null, isLoading: false }),
}));

test('App shows the loading screen while the fallback route loads', async () => {
  const originalPath = window.location.href;
  window.history.replaceState(null, '', '/missing-page');
  try {
    render(<App />);
    expect(screen.getByRole('img', { name: 'Loading' })).toBeInTheDocument();
    expect(await screen.findByText('Page Not Found')).toBeInTheDocument();
  } finally {
    window.history.replaceState(null, '', originalPath);
  }
});

test('provides shared user location to the map route', async () => {
  const originalPath = window.location.href;
  const getCurrentPosition = vi.fn((onSuccess) => {
    onSuccess({ coords: { latitude: 8.162, longitude: 123.188, accuracy: 10 } });
  });
  const browser = window.navigator;
  vi.stubGlobal('navigator', {
    userAgent: browser.userAgent,
    permissions: { query: vi.fn().mockResolvedValue({ state: 'prompt' }) },
    geolocation: { getCurrentPosition },
  });
  window.history.replaceState(null, '', '/');
  try {
    render(<App />);
    expect(screen.getByText('Location pending')).toBeInTheDocument();
    expect(getCurrentPosition).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Request location' }));
    expect(await screen.findByText('8.162, 123.188')).toBeInTheDocument();
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  } finally {
    window.history.replaceState(null, '', originalPath);
    vi.unstubAllGlobals();
  }
});

