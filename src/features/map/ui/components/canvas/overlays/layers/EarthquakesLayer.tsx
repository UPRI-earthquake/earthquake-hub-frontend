import { LayersControl, Marker, Tooltip } from "react-leaflet";
import RegisterableLayerGroup from "../RegisterableLayerGroup";
import { lazy, Suspense, useRef } from "react";
import { ATTRIBUTIONS } from "@/config/attribution";
import usePopupAutoPanPadding from "../../../../../hooks/usePopupAutoPanPadding";
import useEarthquakes from "../../../../../hooks/useEarthquakes";
import EarthquakePopup from "../popups/EarthquakePopup";
import useRecentNearbyEQ from "@/features/map/hooks/useRecentNearbyEQ";

import recentNearbyEQMarkerIcon from "@/assets/recentnearbyeq-marker.svg";
import { DivIcon } from "leaflet";

import styles from "../../../../styles/canvas/overlays/markers/layers/EarthquakesLayer.module.css";
import { formatRelativeTime } from "@/shared/utils/date";


const EventMarkers = lazy(() => import('../markers/EventMarkers'));

export default function EarthquakesLayer() {
  const popupAutoPanPadding = usePopupAutoPanPadding();
  const { earthquakes, filters, popupRef, showEarthquakePopup } = useEarthquakes();
  const eventScope = filters.scope;

  const { 
    earthquake: recentNearbyEQ, 
    isActive: isRecentNearbyEQActive, 
    magnitude: recentNearbyEQMagnitude,
    timeLapsed: recentNearbyEQTimelapsed } = useRecentNearbyEQ();

  const recentNearbyEQMarker = new DivIcon({
    className: `${styles.recentnearbyeqMarker} ${isRecentNearbyEQActive ? styles.recentnearbyeqMarkerActive : ""}`,
    html: `<img height="25" width="25" src="${recentNearbyEQMarkerIcon}" />`,
    iconSize: [25, 25],
  });

  return (<>
    <LayersControl.Overlay checked name="Earthquakes">
      <RegisterableLayerGroup
        overlayId="earthquakes"
        key={eventScope}
        attribution={`<span class="attr-line attr-earthquakes">${ATTRIBUTIONS.UPRIEarthquakes}</span>`}
      >
        <Suspense fallback={null}>
          <EventMarkers
            initEvents={earthquakes}
            filters={filters}
            sseEnabled
            datasetKey={eventScope}
            popupAutoPanPadding={popupAutoPanPadding}
            onClick={(earthquake) => showEarthquakePopup(earthquake.publicID)}
          />
        </Suspense>

        <EarthquakePopup ref={popupRef} />
        
      </RegisterableLayerGroup>
    </LayersControl.Overlay>

    { recentNearbyEQ && <Marker
      icon={recentNearbyEQMarker}
      title={`Nearby M${recentNearbyEQMagnitude} earthquake detected ${formatRelativeTime(recentNearbyEQ.OT)}`}
      position={[ recentNearbyEQ.latitude_value, recentNearbyEQ.longitude_value ]}
      zIndexOffset={20}>
        <Tooltip
          permanent
          direction="bottom"
          offset={[0, 15]}
          opacity={1}
          className={styles.recentnearbyeqMarkerTooltip}>
          <div className={styles.rneTooltipMag}>M{recentNearbyEQMagnitude}</div>
          <div className={styles.rneTooltipDist}>{recentNearbyEQTimelapsed}</div>
        </Tooltip>
      </Marker> }

  </>);
}