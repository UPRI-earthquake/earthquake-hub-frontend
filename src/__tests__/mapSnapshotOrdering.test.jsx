import React from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { EarthquakesProvider } from '@/features/map/contexts/EarthquakesContext';
import { MapViewContext } from '@/features/map/contexts/MapViewContext';
import useEarthquakes from '@/features/map/hooks/useEarthquakes';
import EarthquakesDataHandler from '@/features/map/data/local/EarthquakesDataHandler';
import StationsDataHandler from '@/features/map/data/local/StationsDataHandler';
import RemoteEarthquakesDataHandler from '@/features/map/data/remote/RemoteEarthquakesDataHandler';
import RemoteStationsDataHandler from '@/features/map/data/remote/RemoteStationsDataHandler';
import { UserLocationProvider } from '@/shared/contexts/UserLocationContext';
import * as api from '@/shared/api';

const t1 = '2026-12-01T01:00:00Z';
const t2 = '2026-12-01T02:00:00Z';
const snapshot = { publicID: 'B', OT: t1, last_modification: t1 };
const live = { ...snapshot, last_modification: t2 };
const station = { network: 'AM', code: 'TEST', activity: 'inactive', status: 'Not Streaming', statusSince: t1 };

afterEach(() => vi.restoreAllMocks());

test('switching date ranges starts a new fetch and ignores the superseded response', async () => {
  let finishA;
  vi.spyOn(api, 'sendAPIRequestFromReactQuery').mockResolvedValue({ payload: null });
  const fetch = vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes')
    .mockImplementationOnce(() => new Promise(resolve => { finishA = resolve; }))
    .mockResolvedValueOnce([snapshot]);
  const handler = new EarthquakesDataHandler();
  let view;
  function Watch() { view = useEarthquakes(); return null; }
  render(<QueryClientProvider client={new QueryClient()}>
    <UserLocationProvider>
      <MapViewContext.Provider value={{ earthquakesDataHandler: handler }}>
        <EarthquakesProvider><Watch /></EarthquakesProvider>
      </MapViewContext.Provider>
    </UserLocationProvider>
  </QueryClientProvider>);
  await act(async () => { view.updateFilters({ startDate: '2026-11-01' }); });
  await act(async () => { view.updateFilters({ startDate: '2026-12-01' }); });
  expect(fetch).toHaveBeenCalledTimes(2);
  act(() => handler.receiveEarthquakeFromStream(live));
  await act(async () => { finishA([{ ...snapshot, publicID: 'A' }]); });
  await waitFor(() => expect(view.recentNearbyEQ.info).toBeNull());
  expect(view.filters.startDate).toBe('2026-12-01');
  expect(view.earthquakes).toEqual([live]);
  expect(handler.getEarthquakes()).toEqual([live]);
});

test('a manual snapshot preserves newer updates and new events received while loading', async () => {
  const handler = new EarthquakesDataHandler();
  handler.setFilters({ startDate: '2026-12-01', endDate: '2026-12-02' });
  let finish;
  vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes')
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const pending = handler.reloadEarthquakes();
  const added = { ...live, publicID: 'C', OT: '2026-12-01T12:00:00Z' };
  handler.receiveEarthquakeFromStream(live);
  handler.receiveEarthquakeFromStream(added);
  handler.receiveEarthquakeFromStream({ ...live, publicID: 'outside', OT: '2026-10-01T00:00:00Z' });
  finish([snapshot]);
  await pending;
  expect(handler.getEarthquakes()).toEqual([live, added]);
});

test('a superseded snapshot cannot overwrite a newer manual refresh', async () => {
  let finish;
  const handler = new EarthquakesDataHandler();
  vi.spyOn(RemoteEarthquakesDataHandler.prototype, 'fetchEarthquakes')
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce([snapshot]);
  const first = handler.reloadEarthquakes();
  await handler.reloadEarthquakes();
  handler.receiveEarthquakeFromStream(live);
  finish([{ ...snapshot, publicID: 'A' }]);
  await first;
  expect(handler.getEarthquakes()).toEqual([live]);
});

test.each(['popup', 'list'])('late %s response preserves the newer live station status', async (source) => {
  const handler = new StationsDataHandler();
  const remote = RemoteStationsDataHandler.prototype;
  const list = vi.spyOn(remote, 'fetchAllStations').mockResolvedValueOnce([{ ...station }]);
  await handler.reloadStations();
  let finish;
  const request = source === 'list' ? list : vi.spyOn(remote, 'getStationStatus');
  request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const pending = source === 'list' ? handler.reloadStations() : handler.reloadStationStatus('TEST', 'AM');
  const markerUpdates = vi.fn();
  handler.addStationEventListener('TEST', 'update', markerUpdates);
  handler.receiveStationStatusFromStream('TEST', 'active', 'Streaming', t2);
  finish(source === 'list' ? [{ ...station, latitude: 15 }] : { ...station });
  await pending;
  expect(handler.getStation('TEST')).toMatchObject({ activity: 'active', status: 'Streaming', statusSince: t2 });
  expect(markerUpdates.mock.calls.at(-1)[0].station).toMatchObject({ status: 'Streaming' });
  if (source === 'list') expect(handler.getStation('TEST').latitude).toBe(15);
});
