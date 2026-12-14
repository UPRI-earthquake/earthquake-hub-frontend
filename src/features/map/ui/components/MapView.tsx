import { Suspense, useState } from "react";
import useDevice from "@/shared/hooks/useDevice";
import Toast from "@/shared/ui/components/Toast";
import useMapView from "../../hooks/useMapView";
import MapCanvas from "./canvas/MapCanvas";
import FloatingPanels from "./floating/panels/FloatingPanels";

import "../styles/MapView.css";
import RecentNearbyEQBar from "./floating/RecentNearbyEQBar";
import useRecentNearbyEQ from "../../hooks/useRecentNearbyEQ";

export default function MapView() {
  const { isMobileLandscape, isCompactPanels } = useDevice();
  const [panelOpen] = useState(!isCompactPanels);
  const { initializationStatus, disconnected, failedSnapshots, retrySnapshots, retryInitialization } = useMapView();
  const isRetrying = initializationStatus === "retrying";

  const { earthquake: recentNearbyEarthquake } = useRecentNearbyEQ();

  return (<div
    className="App-body"
    id="main"
    role="main"
    aria-label="Main content"
    data-mobile-landscape={isMobileLandscape ? '1' : '0'}
    data-panel-open={panelOpen ? '1' : '0'}
  >
      <div
        className="mapShell"
        data-hasrne={!!recentNearbyEarthquake}
        data-mobile-landscape={isMobileLandscape ? '1' : '0'}
        data-panel-open={panelOpen ? '1' : '0'}
      >
        <Suspense fallback={null}>
          <MapCanvas />
        </Suspense>
      </div>



      {/* Floating layer */}
      <FloatingPanels />

      <RecentNearbyEQBar />

      {initializationStatus === "ready" && disconnected && (
        <Toast message="Live updates are disconnected. Showing the latest available map data."
          toastType="warning" action={{ label: "Reconnect", onClick: retryInitialization }} />
      )}

      {initializationStatus === "ready" && !disconnected && failedSnapshots.length > 0 && (
        <Toast message={`Could not refresh ${failedSnapshots.join(" and ")}. Displayed data may be out of date.`}
          toastType="warning" action={{ label: "Retry", onClick: retrySnapshots }} />
      )}

      {/* Error message toast (retryable) when initialization fails */}
      {(initializationStatus === "error" || isRetrying) && (
        <Toast
          message={isRetrying ? "Retrying map data…" : "Unable to load map data. Please try again."}
          toastType="error"
        
          action={{ label: "Retry", onClick: retryInitialization, disabled: isRetrying }}
        />
      )}
  </div>);
}
