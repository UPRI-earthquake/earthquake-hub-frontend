import { Circle, LayersControl, Marker, useMap } from "react-leaflet";
import { lazy, Suspense, useEffect } from "react";

import RegisterableLayerGroup from "../RegisterableLayerGroup";
import useUserLocation from "@/features/map/hooks/useUserLocation";
import { DivIcon } from "leaflet";
import { emitToast } from "@/shared/utils/toast";
import UserLocationIcon from "@/assets/userlocation.svg";

const StationMarkers = lazy(() => import('../markers/StationMarkers'));


export default function UserLocationLayer() {
  const { userLocation, requestUserLocation } = useUserLocation();
  const map = useMap();

  useEffect(() => {
    requestUserLocation().catch(e => emitToast(e, "error"));
  }, []);


  useEffect(() => {
    if(userLocation) {
      map.flyTo([ userLocation.latitude, userLocation.longitude ], 7.5);
    }
  }, [userLocation]);

  const markerIcon = new DivIcon({
    className: `userlocation-marker`,
    html: `<img src="${UserLocationIcon}" />`,
    iconSize: [70, 70],
  });

  return <>{
    userLocation && <Marker
      position={[ userLocation.latitude, userLocation.longitude ]}
      icon={markerIcon}
      title="Your current location"
      zIndexOffset={500}
    />
  
  }</>;
}