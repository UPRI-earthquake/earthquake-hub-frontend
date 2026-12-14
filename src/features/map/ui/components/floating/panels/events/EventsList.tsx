import React, { useMemo } from 'react';
import moment from '@/shared/utils/time';
import { filterAndSortEvents } from '../../../../../services/eventFilters';
import SidePanelItem from '../SidePanelItem';
import { EarthquakesDataFilter, EarthquakeShortInfo } from '@/features/map/types/earthquake';

interface EventsListProps { 
  events: EarthquakeShortInfo[];
  filters: EarthquakesDataFilter;
  sort: { by: string; order: string; };
  loading: boolean;
  onItemClick?: (publicID: string) => void;
}

function usableLocation(value: string | null | undefined) {
  const location = value?.trim() ?? '';
  return ['unavailable', 'unable to geocode', 'nominatim unavailable'].includes(location.toLowerCase())
    ? ''
    : location;
}

export default function EventsList({ events, filters, sort, loading, onItemClick }: EventsListProps) {
  const items = useMemo<EarthquakeShortInfo[]>(
    () => filterAndSortEvents(events || [], filters, sort),
    [events, filters, sort],
  );

  const magText = (n: number) => {
    return Number.isFinite(n) ? n.toFixed(1) : String(n ?? '-');
  };

  if (loading) {
    return (
      <div className="sidebar-loader" role="status" aria-live="polite" aria-label="Loading results">
        <div className="sidebar-spinner" aria-hidden />
        <div className="sidebar-loader-text">Fetching earthquakes…</div>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="sidebar-empty">
        <div className="sidebar-empty-inner">
          <div className="sidebar-empty-title">No results</div>
          <div className="sidebar-empty-desc">Try adjusting search or filters.</div>
        </div>
      </div>
    );
  }

  return <>{
    items.map((item) => (
      <SidePanelItem
        key={item.publicID}
        publicID={item.publicID}
        title={magText(item.magnitude_value)}
        depthKm={item.depth_value}
        description={usableLocation(item.place) || usableLocation(item.text)}
        subDescription={moment(item.OT).fromNow()}
        last_modification={item.last_modification}
        onClick={() => onItemClick?.(item.publicID)}
      />
    ))  
  }</>;
}
