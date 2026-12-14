import { createContext, useCallback, useState } from "react";

interface UserLocation { latitude: number, longitude: number, accuracy: number };

interface UserLocationContextType {
  userLocation: UserLocation;
  requestUserLocation: () => Promise<UserLocation>;
}

export const UserLocationContext = createContext<UserLocationContextType | undefined>(undefined);

export function UserLocationProvider({ children }: { children: React.ReactNode}) {
  const [ userLocation, setUserLocation ] = useState<UserLocation | null | undefined>(undefined);
  const requestUserLocation = useCallback(() => new Promise<UserLocation>(async (resolve, reject) => {
    if(userLocation) return resolve({...userLocation});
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
        resolve(retrievedUserLocation);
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

  return (<UserLocationContext.Provider value={{ userLocation, requestUserLocation }}>{children}</UserLocationContext.Provider>);
}