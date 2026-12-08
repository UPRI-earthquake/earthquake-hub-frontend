import { useEffect, useState } from "react";

interface UseDebounceProps {
    initialValue?: string;
    delay: number;
}

interface UseDebounceValues {
    changeValue: (value: string) => any;
    debouncedValue: string;
}

export function useDebounce({ delay, initialValue }: UseDebounceProps): UseDebounceValues {
    const [ currentValue, setCurrentValue ] = useState<string>(initialValue || "");
    const [debouncedValue, setDebouncedValue] = useState<string>(initialValue || "");

    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedValue(currentValue);
        }, delay);

        return () => {
            clearTimeout(handler);
        };
    }, [currentValue, delay]);

    return {
        debouncedValue, 
        changeValue: (value) => setCurrentValue(value)
    };
}