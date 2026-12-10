import EarthquakesLayer from "./layers/EarthquakesLayer";
import FaultLinesLayer from "./layers/FaultLinesLayer";
import PlacesLayer from "./layers/PlacesLayer";
import PlateBoundariesLayer from "./layers/PlateBoundariesLayer";
import StationsLayer from "./layers/StationsLayer";
import UserLocationLayer from "./layers/UserLocationLayer";

export default function MapOverlays() {
  return (<>
    <FaultLinesLayer />
    <PlateBoundariesLayer />
    <EarthquakesLayer />
    <StationsLayer />
    <UserLocationLayer />
    <PlacesLayer />
  </>);
}