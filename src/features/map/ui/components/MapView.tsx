import { Suspense, useEffect, useState } from "react";
import useDevice from "@/shared/hooks/useDevice";
import MapCanvas from "./canvas/MapCanvas";
import FloatingPanels from "./floating/panels/FloatingPanels";

import "../styles/MapView.css";
import useStations from "../../hooks/useStations";
import useEarthquakes from "../../hooks/useEarthquakes";
import SearchArea from "./SearchArea";
import { createPortal } from "react-dom";

export default function MapView() {
  const { isMobileLandscape, isCompactPanels } = useDevice();
  const [panelOpen] = useState(!isCompactPanels);

  const { fetchStations } = useStations();
  const { fetchEarthquakes } = useEarthquakes();
  useEffect(() => {
    fetchStations();
    fetchEarthquakes();
  }, [fetchStations, fetchEarthquakes]);
  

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
        data-mobile-landscape={isMobileLandscape ? '1' : '0'}
        data-panel-open={panelOpen ? '1' : '0'}
      >
        <Suspense fallback={null}>
          <MapCanvas />
        </Suspense>
      </div>

      <SearchArea />

      {/* Floating layer */}
      <FloatingPanels />
  </div>);
}