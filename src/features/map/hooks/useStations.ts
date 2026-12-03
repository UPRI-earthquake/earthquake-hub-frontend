import { useContext } from "react";
import { StationsContext } from "../contexts/StationsContext";

export default function useStations() {
    const context = useContext(StationsContext);

    if(!context) {
        throw new Error("useStations must be used inside StationsProvider");
    }

    return context;
};