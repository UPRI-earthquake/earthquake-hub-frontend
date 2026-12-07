import L from "leaflet";
import { createContext, useEffect, useMemo, useState } from "react";
import StationsDataHandler from "../data/local/StationsDataHandler";
import EarthquakesDataHandler from "../data/local/EarthquakesDataHandler";
import SSEStreamHandler from "../data/local/SSEStreamHandler";
import { EarthquakesProvider } from "./EarthquakesContext";
import { StationsProvider } from "./StationsContext";


interface MapViewContextType {
  activeBase: string;
  setActiveBase: (base: string) => void;
  stationsDataHandler: StationsDataHandler;
  earthquakesDataHandler: EarthquakesDataHandler;
  vectorRenderer: L.Canvas;
  initializationStatus: InitializationStatus;
  disconnected: boolean;
  retryInitialization: () => void;
}

type InitializationStatus = "loading" | "ready" | "error" | "retrying";

export const MapViewContext = createContext<MapViewContextType | undefined>(undefined);

export function MapViewProvider({ children }: { children: React.ReactNode}) {
  const [activeBase, setActiveBase] = useState('satellite');

  const [stationsDataHandler] = useState(() => new StationsDataHandler());
  const [earthquakesDataHandler] = useState(() => new EarthquakesDataHandler());
  const [initialization, setInitialization] = useState<{ attempt: number; status: InitializationStatus }>({
    attempt: 0,
    status: "loading",
  });
  const [disconnected, setDisconnected] = useState(false);
  const { attempt, status: initializationStatus } = initialization;

  // Use a single shared Canvas renderer with a higher click/hover tolerance
  // so both Faults and Plates participate in the same hit-testing layer.
  const vectorRenderer = useMemo(() => L.canvas({ padding: 0.5, tolerance: 12 }), []);

  useEffect(() => {
    let cancelled = false;
    setDisconnected(false);
    const streamHandler = new SSEStreamHandler({
      stations: stationsDataHandler,
      earthquakes: earthquakesDataHandler,
    }, setDisconnected);

    async function initialize() {
      stationsDataHandler.setStatus({ isLoading: true, isPending: true });
      earthquakesDataHandler.setStatus({ isLoading: true, isPending: true });
      try {
        await streamHandler.initialize();
        if (cancelled) return;

        earthquakesDataHandler.startTrackingActiveEarthquakes();
        setInitialization({ attempt, status: "ready" });
      } catch {
        streamHandler.destroy();
        if (!cancelled) setInitialization({ attempt, status: "error" });
      } finally {
        if (!cancelled) {
          stationsDataHandler.setStatus({ isLoading: false, isPending: false });
          earthquakesDataHandler.setStatus({ isLoading: false, isPending: false });
        }
      }
    }

    void initialize();

    return () => {
      cancelled = true;
      streamHandler.destroy();
      earthquakesDataHandler.destroy();
    };
  }, [attempt, earthquakesDataHandler, stationsDataHandler]);

  function retryInitialization() {
    setInitialization((current) => {
      if (current.status !== "error" && !(current.status === "ready" && disconnected)) return current;
      return { attempt: current.attempt + 1, status: "retrying" };
    });
  }
  
  return (<MapViewContext.Provider value={{
    activeBase,
    setActiveBase,
    stationsDataHandler,
    earthquakesDataHandler,
    vectorRenderer,
    initializationStatus,
    disconnected,
    retryInitialization,
  }}>
    <StationsProvider>
      <EarthquakesProvider>
        {children}  
      </EarthquakesProvider>
    </StationsProvider>
  </MapViewContext.Provider>);
}
