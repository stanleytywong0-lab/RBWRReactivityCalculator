// src/components/ReactivityCalculator.jsx
import React from 'react';
import { useLiveReactorData } from '../hooks/useLiveReactorData'; 

/**
 * The main calculator component that consumes live server data state.
 */
const ReactivityCalculator = () => {
    // Uses the hook, which now polls every 15 seconds (15000ms) by default
    const { reactorData, isLoading, error } = useLiveReactorData();

    let DataDisplay;

    if (isLoading) {
        DataDisplay = <p className="status-message status-loading">📡 Syncing live reactor data... Checking for updates every 15 seconds.</p>;
    } else if (error) {
        DataDisplay = <p className="status-message error">⚠️ Error: {error}</p>;
    } else if (!reactorData) {
         // Display this message only after loading has completed and no data was set.
         DataDisplay = <p className="status-message warning">No server data found or initial sync failed.</p>;
    } 
    else {
        // Data is successfully loaded and available for calculation/display
        const unit1State = reactorData?.state?.Unit1;

        DataDisplay = (
            <div className="reactor-metrics grid">
                <h3>Core Reactor Metrics (Unit 1):</h3>
                {unit1State && (
                    <>
                        <div className="metric-card">
                            <strong>Reactor Temp:</strong> {parseFloat(unit1State['Reactor Temp']).toFixed(2)} °C
                        </div>
                        <div className="metric-card">
                            <strong>APRM:</strong> {parseFloat(unit1State['APRM']).toFixed(2)} %
                        </div>
                         <div className="metric-card">
                            <strong>Pressure:</strong> {parseFloat(unit1State.Pressure).toFixed(2)} PSI
                        </div>
                    </>
                )}
            </div>
        );
    }

    return (
        <div className="calculator-container">
            <h1>RBWR Reactivity Calculator</h1>
            
            {/* Live Data Sync Section */}
            <section className="live-sync-feed border p-4 mb-4">
                <h2>Live Server Sync:</h2>
                {DataDisplay}
                <small className="text-muted mt-2 d-block">*Data refreshes automatically every 15 seconds.</small>
            </section>

            {/* Placeholder for existing calculation controls and display logic */}
             <div className="existing-content">
                 {/* Your core reactivity input sliders/controls go here. */}
                 <p>Calculation Inputs Area...</p>
             </div>
        </div>
    );
};

export default ReactivityCalculator;
