/**
 * Coordinates sanitized wallet session status with approved JosJis origins.
 * Remote notifications are display-only and never grant transaction authority.
 */
import {
    Wallet,
    createCrossOriginWalletBridge
} from "https://code.josjis.dev/core/public/wallet.js";

let activeBridge = null;
let activeCleanup = null;

export function requestWalletBroker(method, params = {}) {
    if (!activeBridge) {
        throw new Error("Central wallet bridge is not initialized.");
    }

    return activeBridge.ready.then(() => activeBridge.request(method, params));
}

export function startCrossOriginWalletSync() {
    if (activeCleanup) {
        return activeCleanup;
    }

    let bridge;

    try {
        bridge = createCrossOriginWalletBridge({
            onSession(snapshot, metadata) {
                window.dispatchEvent(
                    new CustomEvent("josjis:remote-wallet-session", {
                        detail: {
                            snapshot,
                            origin: metadata.origin,
                            timestamp: metadata.timestamp
                        }
                    })
                );
            }
        });
    } catch (error) {
        console.warn(
            "[josjis] Cross-origin wallet bridge is unavailable:",
            error
        );
        return () => {};
    }

    activeBridge = bridge;
    bridge.ready.catch(error => {
        console.warn(
            "[josjis] Cross-origin wallet bridge handshake failed:",
            error
        );
    });

    let unsubscribeSession = () => {};
    let cleaned = false;

    const cleanup = () => {
        if (cleaned) {
            return;
        }

        cleaned = true;
        window.removeEventListener("pagehide", cleanup);
        unsubscribeSession();
        bridge.destroy();

        if (activeBridge === bridge) {
            activeBridge = null;
            activeCleanup = null;
        }
    };

    try {
        unsubscribeSession = Wallet.subscribeSession(
            snapshot => {
                bridge.publishSession({
                    connected: Boolean(snapshot?.connected),
                    address: snapshot?.address || null,
                    chainId: snapshot?.chainId ?? null,
                    correctNetwork: Boolean(snapshot?.correctNetwork),
                    ready: Boolean(snapshot?.ready)
                });
            },
            { emitCurrent: true }
        );
    } catch (error) {
        console.warn(
            "[josjis] Unable to subscribe to the local wallet session:",
            error
        );
        cleanup();
        return () => {};
    }

    window.addEventListener("pagehide", cleanup, { once: true });
    activeCleanup = cleanup;

    return cleanup;
}
