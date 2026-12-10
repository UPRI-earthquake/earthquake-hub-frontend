import React, { useState } from 'react';
import L from 'leaflet';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { sendAPIRequestFromReactQuery } from '@/shared/api';
import { MapViewContext } from '@/features/map/contexts/MapViewContext';
import SearchArea from '@/features/map/ui/components/SearchArea';
import PlacesLayer from '@/features/map/ui/components/canvas/overlays/layers/PlacesLayer';
import { useMap } from 'react-leaflet';

vi.mock('@/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  sendAPIRequestFromReactQuery: vi.fn(),
}));

vi.mock('react-leaflet', () => ({
  useMap: vi.fn(),
  GeoJSON: ({ data }) => <output aria-label="Highlighted geometry">{JSON.stringify(data)}</output>,
}));

const city = {
  id: 123,
  psgc_code: '0800000123',
  scope: 'muncity',
  name: 'Tacloban City',
  parents: { province: 'Leyte', region: 'Eastern Visayas' },
};
const region = {
  id: 456,
  psgc_code: '0800000000',
  scope: 'region',
  name: 'Eastern Visayas',
  parents: {},
};
const cityDetails = {
  ...city,
  geometry: {
    type: 'Polygon',
    coordinates: [[[125, 11], [126, 11], [126, 12], [125, 11]]],
  },
};

function searchResponse(...places) {
  return { payload: { places, faults: [], stations: [] } };
}

function deferred() {
  let resolve;
  const promise = new Promise((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function SearchMap() {
  const [highlightedPlace, setHighlightedPlace] = useState();

  return (
    <MapViewContext.Provider value={{ highlightedPlace, setHighlightedPlace }}>
      <SearchArea />
      <PlacesLayer />
    </MapViewContext.Provider>
  );
}

let queryClient;

function renderSearch() {
  const flyToBounds = vi.fn();
  useMap.mockReturnValue({ getSize: () => L.point(1000, 600), flyToBounds });
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, cacheTime: Infinity } },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <SearchMap />
    </QueryClientProvider>,
  );
  const input = screen.getByRole('textbox', { name: /search for places/i });

  return {
    input,
    flyToBounds,
    type: (value) => fireEvent.change(input, { target: { value } }),
  };
}

function resultsPopup() {
  return screen.queryByRole('region', { name: 'Search results' });
}

function clearSearch() {
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
}

afterEach(() => {
  cleanup();
  queryClient?.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  sendAPIRequestFromReactQuery.mockReset();
  useMap.mockReset();
});

test('keeps the search available without requesting results for empty or whitespace-only input', async () => {
  vi.useFakeTimers();
  const { input, type } = renderSearch();

  expect(input).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
  expect(resultsPopup()).not.toBeInTheDocument();

  type('   ');
  await act(() => vi.advanceTimersByTimeAsync(300));

  expect(resultsPopup()).not.toBeInTheDocument();
  expect(sendAPIRequestFromReactQuery).not.toHaveBeenCalled();
});

test('debounces rapid edits and requests the trimmed, URL-encoded latest keyword', async () => {
  vi.useFakeTimers();
  sendAPIRequestFromReactQuery.mockResolvedValue(searchResponse());
  const { type } = renderSearch();

  type('Sa');
  await act(() => vi.advanceTimersByTimeAsync(200));
  type('  San José & East  ');
  await act(() => vi.advanceTimersByTimeAsync(299));
  expect(sendAPIRequestFromReactQuery).not.toHaveBeenCalled();

  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(1);
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledWith({
    host: 'backend',
    path: '/search?category=all&keyword=San%20Jos%C3%A9%20%26%20East',
  });
});

test('shows loading, then renders place names, their parent locations, and a scope fallback', async () => {
  const request = deferred();
  sendAPIRequestFromReactQuery.mockReturnValue(request.promise);
  const { type } = renderSearch();

  type('Visayas');
  expect(within(resultsPopup()).getByRole('status')).toHaveTextContent('Loading search results');
  await waitFor(() => expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(1));
  request.resolve(searchResponse(city, region));

  const popup = within(resultsPopup());
  const list = await popup.findByRole('list');
  expect(list.tagName).toBe('DIV');
  const rows = within(list).getAllByRole('listitem');
  expect(rows).toHaveLength(2);
  expect(rows.map((row) => row.tagName)).toEqual(['DIV', 'DIV']);
  expect(rows[0]).toHaveTextContent(city.name);
  expect(rows[0]).toHaveTextContent('Leyte, Eastern Visayas');
  expect(rows[1]).toHaveTextContent(region.name);
  expect(within(rows[1]).getByText('Region')).toBeVisible();
  expect(popup.queryByRole('status')).not.toBeInTheDocument();
});

test('shows an empty state when the search returns no matching places', async () => {
  sendAPIRequestFromReactQuery.mockResolvedValue(searchResponse());
  const { type } = renderSearch();

  type('No matching place');
  expect(await within(resultsPopup()).findByText('No Results')).toBeVisible();
  expect(within(resultsPopup()).queryAllByRole('listitem')).toHaveLength(0);
});

test('dismisses results on an outside click and reopens them when the search input is clicked', async () => {
  sendAPIRequestFromReactQuery.mockResolvedValue(searchResponse(city));
  const { input, type } = renderSearch();
  type('Tacloban');

  fireEvent.click(await screen.findByRole('heading', { name: 'Places' }));
  fireEvent.click(input);
  expect(resultsPopup()).toBeVisible();

  const searchBar = screen.getByRole('search', { name: 'Map search' });
  fireEvent.click(searchBar.parentElement);
  expect(resultsPopup()).not.toBeInTheDocument();
  expect(input).toHaveValue('Tacloban');

  fireEvent.click(input);
  expect(resultsPopup()).toBeVisible();
  expect(screen.getByText(city.name)).toBeVisible();
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(1);
});

test('keeps the newest results when an older search finishes later', async () => {
  const olderRequest = deferred();
  sendAPIRequestFromReactQuery
    .mockReturnValueOnce(olderRequest.promise)
    .mockResolvedValueOnce(searchResponse(region));
  const { type } = renderSearch();

  type('Tacloban');
  await waitFor(() => expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(1));
  type('Visayas');
  expect(await screen.findByText(region.name)).toBeVisible();

  olderRequest.resolve(searchResponse(city));
  await waitFor(() => {
    expect(queryClient.getQueryData(['search', 'all', 'Tacloban'])).toEqual(searchResponse(city).payload);
  });
  expect(screen.getByText(region.name)).toBeVisible();
  expect(screen.queryByText(city.name)).not.toBeInTheDocument();
});

test('allows another search after a request fails', async () => {
  const requestError = new Error('Search service unavailable');
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
  sendAPIRequestFromReactQuery
    .mockRejectedValueOnce(requestError)
    .mockResolvedValueOnce(searchResponse(city));
  const { type } = renderSearch();

  type('Leyte');
  await waitFor(() => expect(errorLog).toHaveBeenCalledWith(requestError));
  await waitFor(() => expect(screen.queryByText(/loading search results/i)).not.toBeInTheDocument());
  expect(within(resultsPopup()).queryAllByRole('listitem')).toHaveLength(0);

  type('Tacloban');
  expect(await screen.findByText(city.name)).toBeVisible();
});

test('retries the current search from the popup after a request fails', async () => {
  const retryRequest = deferred();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  sendAPIRequestFromReactQuery
    .mockRejectedValueOnce(new Error('Search service unavailable'))
    .mockReturnValueOnce(retryRequest.promise);
  const { type } = renderSearch();

  type('Tacloban');
  const popup = within(resultsPopup());
  expect(await popup.findByRole('alert')).toHaveTextContent('Could not load search results.');
  fireEvent.click(popup.getByRole('button', { name: 'Retry' }));

  expect(await popup.findByRole('status')).toHaveTextContent('Loading search results');
  expect(sendAPIRequestFromReactQuery).toHaveBeenCalledTimes(2);
  expect(sendAPIRequestFromReactQuery).toHaveBeenLastCalledWith({
    host: 'backend',
    path: '/search?category=all&keyword=Tacloban',
  });

  retryRequest.resolve(searchResponse(city));
  expect(await popup.findByText(city.name)).toBeVisible();
});

test('clearing before the debounce closes the popup, restores focus, and cancels the search', async () => {
  vi.useFakeTimers();
  const { input, type } = renderSearch();

  type('Tacloban');
  expect(resultsPopup()).toBeInTheDocument();
  clearSearch();
  await act(() => vi.advanceTimersByTimeAsync(300));

  expect(input).toHaveValue('');
  expect(input).toHaveFocus();
  expect(resultsPopup()).not.toBeInTheDocument();
  expect(sendAPIRequestFromReactQuery).not.toHaveBeenCalled();
});

test('selecting a place fetches its details, highlights its geometry, and fits its bounds until cleared', async () => {
  const detailsRequest = deferred();
  sendAPIRequestFromReactQuery
    .mockResolvedValueOnce(searchResponse(region, city))
    .mockReturnValueOnce(detailsRequest.promise);
  const { input, flyToBounds, type } = renderSearch();

  type('Tacloban');
  fireEvent.click(await screen.findByText(city.name));

  expect(input).toHaveValue('Tacloban');
  expect(resultsPopup()).not.toBeInTheDocument();
  expect(sendAPIRequestFromReactQuery).toHaveBeenLastCalledWith({
    host: 'backend',
    path: '/places/123',
  });
  expect(flyToBounds).not.toHaveBeenCalled();
  detailsRequest.resolve({ payload: cityDetails });

  const geometry = await screen.findByRole('status', { name: 'Highlighted geometry' });
  expect(JSON.parse(geometry.textContent)).toEqual(cityDetails.geometry);
  expect(flyToBounds).toHaveBeenCalledTimes(1);
  const [bounds, options] = flyToBounds.mock.calls[0];
  expect(bounds.toBBoxString()).toBe('125,11,126,12');
  expect(options).toEqual({ padding: L.point(150, 90), animate: true });

  clearSearch();
  expect(screen.queryByRole('status', { name: 'Highlighted geometry' })).not.toBeInTheDocument();
  expect(flyToBounds).toHaveBeenCalledTimes(1);
});

test('emits a toast when place details fail and allows selecting the same place again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const dispatchEvent = vi.spyOn(window, 'dispatchEvent');
  sendAPIRequestFromReactQuery
    .mockResolvedValueOnce(searchResponse(city))
    .mockRejectedValueOnce(new Error('Place details unavailable'))
    .mockResolvedValueOnce({ payload: cityDetails });
  const { type } = renderSearch();

  type('Tacloban');
  fireEvent.click(await screen.findByText(city.name));

  const placeResult = await screen.findByText(city.name);
  const toastEvents = dispatchEvent.mock.calls
    .map(([event]) => event)
    .filter((event) => event.type === 'ui:toast');
  expect(toastEvents).toHaveLength(1);
  expect(toastEvents[0].detail).toEqual({
    message: 'Could not retrieve place details. Please try again.',
    type: 'error',
  });
  expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();

  fireEvent.click(placeResult);
  expect(await screen.findByRole('status', { name: 'Highlighted geometry' })).toBeVisible();
  expect(sendAPIRequestFromReactQuery).toHaveBeenLastCalledWith({
    host: 'backend',
    path: '/places/123',
  });
});
