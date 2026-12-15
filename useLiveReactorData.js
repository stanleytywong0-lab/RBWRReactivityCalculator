// src/hooks/useLiveReactorData.js

import { useState, useEffect } from 'react';

/**
 * Custom Hook to fetch and manage live server data from the RBWR API.
 * @param {string} apiEndpoint The URL of the public server data endpoint.
 * @param {number} intervalMs The refresh interval in milliseconds (15000 for 15 seconds).
 * @returns {{reactorData: object | null, isLoading: boolean, error: string | null}} Object containing the latest data and status flags.
 */
export const useLiveReactorData = (apiEndpoint = 'https://rbwr.hotment.dev/api/public/servers', intervalMs = 15000) => { // Updated default value to 15s
    const [reactorData, setReactorData] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        let intervalId = null;

        const fetchData = async () => {
            setIsLoading(true);
            setError(null);
            try {
                // Standard fetch API used for external resource calls
                const response = await fetch(apiEndpoint); 
                if (!response.ok) {
                    throw new Error(`HTTP error! Status: ${response.status}`);
                }
                const jsonResponse = await response.json();

                // Data validation based on provided structure
                if (jsonResponse && jsonResponse.success && jsonResponse.data && jsonResponse.data.servers) {
                    const serversArray = jsonResponse.data.servers;
                    
                    // Assuming the first server found is the primary target for display
                    const primaryServerData = serversArray[0]; 
                    
                    setReactorData(primaryServerData);
                } else {
                     throw new Error("Invalid data format received from API. Missing 'success' or 'data.servers'.");
                }

            } catch (err) {
                console.error("Error fetching live server data:", err);
                setError(`Failed to load data: ${err.message}. Please check your network connection or the API status.`);
                setReactorData(null); // Clear old data on failure
            } finally {
                setIsLoading(false);
            }
        };

        // 1. Fetch immediately upon component mount
        fetchData();

        // 2. Set up the polling interval (now using the passed intervalMs)
        intervalId = setInterval(() => {
            fetchData();
        }, intervalMs);

        // Cleanup function: Clears the interval when the component unmounts
        return () => clearInterval(intervalId);
    }, [apiEndpoint, intervalMs]); 

    return { reactorData, isLoading, error };
};
