import { useContext } from "react";
import { UserLocationContext } from "../contexts/UserLocationContext";

export default function useUserLocation() {
    const context = useContext(UserLocationContext);

    if(!context) {
        throw new Error("useUserLocation must be used inside UserLocationProvider");
    }

    return context;
};