import { useCallback, useState } from "react";

interface UserLocation { latitude: number, longitude: number, accuracy: number };

interface UseUserLocationReturn {
  userLocation: UserLocation;
  requestUserLocation: () => Promise<UserLocation>;
}

export default function useUserLocation(): UseUserLocationReturn {
  const [ userLocation, setUserLocation ] = useState<UserLocation | null | undefined>(undefined);
  const requestUserLocation = useCallback(() => new Promise<UserLocation>(async (resolve, reject) => {
    if(userLocation) return {...userLocation};
    if(userLocation === null) 

    if (!navigator.geolocation) reject("Geolocation is not supported by this browser");
    

    const permission = await navigator.permissions.query({
      name: "geolocation",
    });

    if(permission.state === "denied") reject("Location access denied. Please allow location access to enable more features.");

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const retrievedUserLocation = { latitude, longitude, accuracy };
        setUserLocation(retrievedUserLocation);
        resolve(userLocation);
      },
      (error) => {
        switch (error.code) {
          case error.PERMISSION_DENIED:
            setUserLocation(null);
            reject("Location access denied. Please allow location access to enable more features.");
            break;
          case error.POSITION_UNAVAILABLE:
            reject("Location unavailable.");
            break;
          case error.TIMEOUT:
            reject("Location request timed out.");
            break;
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  }), [userLocation]);

  return { userLocation, requestUserLocation };

}