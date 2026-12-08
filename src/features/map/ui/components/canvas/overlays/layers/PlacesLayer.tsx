import { useEffect, useMemo, useState } from "react";
import { LayersControl, useMap } from "react-leaflet";
import { GeoJSON } from "react-leaflet";
import L from "leaflet";
import useMapView from "@/features/map/hooks/useMapView";


export default function PlacesLayer() {
  const map = useMap();

  const { highlightedPlace } = useMapView();

  useEffect(() => {
    if(!highlightedPlace) return;
    const { geometry } = highlightedPlace;

    const geoJson = L.geoJSON(geometry);
    const bounds = geoJson.getBounds();

    if (!bounds.isValid()) return;

    const size = map.getSize();

    // Leave 15% padding on each side,
    // so the polygon occupies 70% of the viewport.
    const padding = L.point(
      size.x * 0.15,
      size.y * 0.15
    );

    map.flyToBounds(bounds, {
      padding,
      animate: true,
    });
  }, [highlightedPlace, map]);

  return (<>
    { highlightedPlace && <GeoJSON
        key={highlightedPlace.psgc_code}
        data={highlightedPlace.geometry}
        style={{
          color: "#ef4444",
          weight: 2,
          fillOpacity: 0,
        }}
        interactive={false}
      /> }
  </>);
}