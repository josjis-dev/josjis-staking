
import {
    configReady,
    getConfig
} from "https://josjis.dev/config/config-loader.js";

await configReady;

const APP_CONFIG = getConfig();

const { Contract } = await import(
    APP_CONFIG.dependencies.ethers.source
);

import {
    Wallet
} from "https://josjis.dev/assets/js/core/public/wallet.js";

import {
    Transaction
} from "https://josjis.dev/assets/js/core/public/transaction.js";

import {
    CONFIG,
    TOKEN_ABI,
    STAKING_ABI
} from "./config.js";

let walletProvider = null;
let rawWalletProvider = null;
let browserProvider = null;
let walletSigner = null;
let walletAddress = null;
let walletChainId = null;
let providerInitialization = null;
let walletListenersCleanup = null;

const subscriptionListeners = {
    provider: new Set(),
    account: new Set(),
    network: new Set(),
    state: new Set()
};

const coreSubscriptions = {
    provider: null,
    account: null,
    network: null,
    state: null
};

export function validateWalletProvider(provider) {
    if (
        !provider ||
        typeof provider.request !== "function"
    ) {
        throw new Error(
            "Invalid wallet provider. Reconnect your wallet."
        );
    }

    return true;
}

function isUniversalProvider(provider) {
    return Boolean(
        provider &&
        provider.rpcProviders &&
        typeof provider.request === "function"
    );
}

function invalidateLocalSignerReferences() {
    browserProvider = null;
    walletSigner = null;
}

function normalizeAddress(address) {
    if (
        typeof address !== "string" ||
        !address.trim()
    ) {
        return null;
    }

    return address.trim();
}

function normalizeChainId(chainId) {
    if (
        chainId === undefined ||
        chainId === null ||
        chainId === ""
    ) {
        return null;
    }

    let normalized;

    try {
        normalized = Number(chainId);
    } catch {
        return null;
    }

    return Number.isSafeInteger(normalized)
        ? normalized
        : null;
}

function readAppKitSession() {
    try {
        return {
            address: normalizeAddress(Wallet.getAddress()),
            chainId: normalizeChainId(Wallet.getChainId())
        };
    } catch (error) {
        console.error(
            "[JJS Wallet] Unable to read AppKit session:",
            error
        );

        return null;
    }
}

/**
 * Reads the chain ID directly from the active EIP-1193 provider.
 * This avoids relying on BrowserProvider.getNetwork() for
 * repeated wallet network checks.
 */
async function readProviderChainId(provider = null) {
    const activeProvider =
        provider || Transaction.getWalletProvider();

    if (!activeProvider) {
        throw new Error(
            "Wallet provider is unavailable."
        );
    }

    validateWalletProvider(activeProvider);

    let result;

    try {
        result = await activeProvider.request({
            method: "eth_chainId"
        });
    } catch (error) {
        console.error(
            "[JJS Wallet] Failed to read wallet chain ID:",
            error
        );

        throw new Error(
            "Unable to read the wallet network. Check your wallet connection and RPC availability."
        );
    }

    const chainId = normalizeChainId(result);

    if (chainId === null) {
        throw new Error(
            "Wallet returned an invalid network ID."
        );
    }

    return chainId;
}

function syncCoreProviderReferences() {
    walletProvider = Transaction.getWalletProvider();

    return walletProvider;
}

export function setWalletProvider(provider) {
    if (!provider) {
        clearWalletSession();
        return false;
    }

    validateWalletProvider(provider);

    const previousProvider =
        Transaction.getWalletProvider();

    if (provider !== previousProvider) {
        Transaction.setWalletProvider(provider);
        invalidateLocalSignerReferences();
    }

    walletProvider =
        Transaction.getWalletProvider();

    if (!walletProvider) {
        throw new Error(
            "JosJis Core could not initialize the wallet provider."
        );
    }

    rawWalletProvider = provider;

    console.log(
        "[JJS Wallet] Provider registered through JosJis Core."
    );

    console.log(
        "[JJS Wallet] Universal Provider:",
        isUniversalProvider(provider)
    );

    return true;
}

export function getWalletProvider() {
    return syncCoreProviderReferences();
}

export function syncAppKitAccount() {
    const session = readAppKitSession();

    if (!session) {
        return null;
    }

    const previousAddress = walletAddress;
    const previousChainId = walletChainId;

    if (
        previousAddress !== session.address ||
        previousChainId !== session.chainId
    ) {
        invalidateLocalSignerReferences();
    }

    walletAddress = session.address;
    walletChainId = session.chainId;

    if (!walletAddress) {
        return null;
    }

    return {
        address: walletAddress,
        chainId: walletChainId
    };
}

export async function initializeWalletProvider() {
    if (providerInitialization) {
        return providerInitialization;
    }

    providerInitialization = (async () => {
        try {
            const existingProvider =
                Transaction.getWalletProvider();

            if (existingProvider) {
                walletProvider = existingProvider;
                return walletProvider;
            }

            const initializedBrowserProvider =
                await Transaction.getBrowserProvider();

            const initializedProvider =
                Transaction.getWalletProvider();

            if (
                !initializedProvider ||
                !initializedBrowserProvider
            ) {
                throw new Error(
                    "AppKit EVM provider could not be initialized."
                );
            }

            walletProvider = initializedProvider;
            browserProvider = initializedBrowserProvider;

            console.log(
                "[JJS Wallet] Provider initialized through Core."
            );

            return walletProvider;

        } catch (error) {
            console.error(
                "[JJS Wallet] Provider initialization error:",
                error
            );

            walletProvider =
                Transaction.getWalletProvider();

            return walletProvider || null;

        } finally {
            providerInitialization = null;
        }
    })();

    return providerInitialization;
}

function notifySubscriptionListeners(type, payload) {
    const listeners = subscriptionListeners[type];

    if (!listeners) {
        return;
    }

    for (const listener of [...listeners]) {
        try {
            listener(payload);
        } catch (error) {
            console.error(
                `[JJS Wallet] ${type} callback error:`,
                error
            );
        }
    }
}

function registerSubscription(
    type,
    callback,
    subscribe,
    normalize
) {
    if (typeof callback !== "function") {
        return () => {};
    }

    const listeners = subscriptionListeners[type];

    if (!listeners) {
        throw new Error(
            "Unsupported wallet subscription type."
        );
    }

    listeners.add(callback);

    if (!coreSubscriptions[type]) {
        try {
            const unsubscribe = subscribe(payload => {
                try {
                    const normalizedPayload =
                        normalize(payload);

                    notifySubscriptionListeners(
                        type,
                        normalizedPayload
                    );
                } catch (error) {
                    console.error(
                        `[JJS Wallet] ${type} event error:`,
                        error
                    );
                }
            });

            coreSubscriptions[type] =
                typeof unsubscribe === "function"
                    ? unsubscribe
                    : () => {};

        } catch (error) {
            listeners.delete(callback);
            throw error;
        }
    }

    let active = true;

    return () => {
        if (!active) {
            return;
        }

        active = false;
        listeners.delete(callback);

        if (listeners.size === 0) {
            const unsubscribe =
                coreSubscriptions[type];

            coreSubscriptions[type] = null;

            if (typeof unsubscribe === "function") {
                try {
                    unsubscribe();
                } catch (error) {
                    console.error(
                        `[JJS Wallet] ${type} unsubscribe error:`,
                        error
                    );
                }
            }
        }
    };
}

export function subscribeWalletProvider(
    callback = () => {}
) {
    let active = true;

    const unsubscribe = registerSubscription(
        "provider",
        callback,
        handler => Wallet.subscribeProviders(handler),
        providers => {
            const provider =
                providers?.eip155 || null;

            if (!provider) {
                walletProvider = null;
                rawWalletProvider = null;

                invalidateLocalSignerReferences();

                return {
                    provider: null,
                    error: null
                };
            }

            setWalletProvider(provider);

            return {
                provider: walletProvider,
                error: null
            };
        }
    );

    initializeWalletProvider()
        .then(provider => {
            if (!active || !provider) {
                return;
            }

            callback({
                provider,
                error: null
            });
        })
        .catch(error => {
            if (!active) {
                return;
            }

            callback({
                provider: null,
                error
            });
        });

    return () => {
        active = false;
        unsubscribe();
    };
}

export function subscribeWalletAccount(
    callback = () => {}
) {
    return registerSubscription(
        "account",
        callback,
        handler => Wallet.subscribeAccount(handler),
        account => {
            const session = syncAppKitAccount();

            return {
                ...(account || {}),
                address: session?.address || null,
                chainId: session?.chainId ?? null,
                provider: Transaction.getWalletProvider()
            };
        }
    );
}

export function subscribeWalletNetwork(
    callback = () => {}
) {
    return registerSubscription(
        "network",
        callback,
        handler => Wallet.subscribeNetwork(handler),
        network => {
            const session = readAppKitSession();

            const nextChainId =
                session?.chainId ??
                normalizeChainId(network?.chainId);

            if (walletChainId !== nextChainId) {
                invalidateLocalSignerReferences();
            }

            walletChainId = nextChainId;

            return {
                ...(network || {}),
                chainId: walletChainId
            };
        }
    );
}

export function subscribeWalletState(
    callback = () => {}
) {
    return registerSubscription(
        "state",
        callback,
        handler => Wallet.subscribeState(handler),
        () => syncAppKitAccount()
    );
}

export function initializeWalletListeners(
    callbacks = {}
) {
    if (walletListenersCleanup) {
        walletListenersCleanup();
        walletListenersCleanup = null;
    }

    const unsubscribers = [];

    try {
        unsubscribers.push(
            subscribeWalletState(
                callbacks.onState || (() => {})
            )
        );

        unsubscribers.push(
            subscribeWalletAccount(
                callbacks.onAccount || (() => {})
            )
        );

        unsubscribers.push(
            subscribeWalletNetwork(
                callbacks.onNetwork || (() => {})
            )
        );

        unsubscribers.push(
            subscribeWalletProvider(
                callbacks.onProvider || (() => {})
            )
        );

    } catch (error) {
        for (const unsubscribe of unsubscribers) {
            unsubscribe();
        }

        throw error;
    }

    syncAppKitAccount();

    let active = true;

    walletListenersCleanup = () => {
        if (!active) {
            return;
        }

        active = false;

        for (const unsubscribe of unsubscribers) {
            unsubscribe();
        }
    };

    return walletListenersCleanup;
}

export async function createBrowserProvider(
    provider = null
) {
    if (provider) {
        validateWalletProvider(provider);

        const currentProvider =
            Transaction.getWalletProvider();

        if (provider !== currentProvider) {
            setWalletProvider(provider);
        }
    }

    const initializedProvider =
        await Transaction.getBrowserProvider();

    if (!initializedProvider) {
        invalidateLocalSignerReferences();

        throw new Error(
            "JosJis Core BrowserProvider is unavailable."
        );
    }

    browserProvider = initializedProvider;

    walletProvider =
        Transaction.getWalletProvider();

    return browserProvider;
}

export async function getConnectedAddress(
    provider = null
) {
    const activeProvider =
        provider || Transaction.getWalletProvider();

    if (activeProvider) {
        validateWalletProvider(activeProvider);

        let accounts;

        try {
            accounts = await activeProvider.request({
                method: "eth_accounts"
            });
        } catch (error) {
            console.error(
                "[JJS Wallet] Account request failed:",
                error
            );

            throw new Error(
                "Unable to read connected wallet accounts."
            );
        }

        if (
            Array.isArray(accounts) &&
            accounts.length > 0 &&
            typeof accounts[0] === "string"
        ) {
            walletAddress = accounts[0];
            return accounts[0];
        }
    }

    const address =
        normalizeAddress(Wallet.getAddress());

    if (address) {
        walletAddress = address;
        return address;
    }

    throw new Error(
        "No connected wallet account found."
    );
}

export async function getWalletSigner(provider = null) {
    if (provider) {
        setWalletProvider(provider);
    }

    let activeProvider =
        Transaction.getWalletProvider();

    if (!activeProvider) {
        await initializeWalletProvider();

        activeProvider =
            Transaction.getWalletProvider();
    }

    if (!activeProvider) {
        throw new Error(
            "Wallet provider is unavailable."
        );
    }

    const initialSession = syncAppKitAccount();

    if (!initialSession?.address) {
        throw new Error(
            "Wallet is not connected."
        );
    }

    if (initialSession.chainId !== CONFIG.chainId) {
        throw new Error(
            "Please switch your wallet to Polygon Mainnet."
        );
    }

    const providerChainId =
        await readProviderChainId(activeProvider);

    if (providerChainId !== CONFIG.chainId) {
        throw new Error(
            "Please switch your wallet to Polygon Mainnet."
        );
    }

    const signer =
        await Transaction.getWalletSigner();

    if (!signer) {
        throw new Error(
            "JosJis Core wallet signer is unavailable."
        );
    }

    const initializedBrowserProvider =
        await Transaction.getBrowserProvider();

    if (!initializedBrowserProvider) {
        invalidateLocalSignerReferences();

        throw new Error(
            "JosJis Core BrowserProvider is unavailable."
        );
    }

    const signerAddress =
        await signer.getAddress();

    const currentSession = readAppKitSession();

    const latestChainId =
        await readProviderChainId(activeProvider);

    if (
        !currentSession?.address ||
        currentSession.chainId !== CONFIG.chainId ||
        latestChainId !== CONFIG.chainId ||
        currentSession.address.toLowerCase() !==
            signerAddress.toLowerCase() ||
        initialSession.address.toLowerCase() !==
            currentSession.address.toLowerCase()
    ) {
        invalidateLocalSignerReferences();

        throw new Error(
            "Wallet account or network changed. Please reconnect your wallet."
        );
    }

    walletProvider =
        Transaction.getWalletProvider();

    browserProvider = initializedBrowserProvider;
    walletSigner = signer;

    walletAddress = signerAddress;
    walletChainId = latestChainId;

    return walletSigner;
}

export async function getSignerContracts() {
    const session = syncAppKitAccount();

    if (!session?.address) {
        throw new Error(
            "Wallet is not connected."
        );
    }

    if (session.chainId !== CONFIG.chainId) {
        throw new Error(
            "Please switch your wallet to Polygon Mainnet."
        );
    }

    const signer = await getWalletSigner();

    const currentBrowserProvider =
        await createBrowserProvider();

    const activeProvider =
        Transaction.getWalletProvider();

    const chainId =
        await readProviderChainId(activeProvider);

    const address =
        await signer.getAddress();

    const currentSession = readAppKitSession();

    if (
        chainId !== CONFIG.chainId ||
        !currentSession?.address ||
        currentSession.chainId !== CONFIG.chainId ||
        currentSession.address.toLowerCase() !==
            address.toLowerCase()
    ) {
        invalidateLocalSignerReferences();

        throw new Error(
            "Wallet account or network mismatch. Reconnect your wallet."
        );
    }

    const tokenContract = new Contract(
        CONFIG.tokenAddress,
        TOKEN_ABI,
        signer
    );

    const stakingContract = new Contract(
        CONFIG.stakingAddress,
        STAKING_ABI,
        signer
    );

    walletProvider =
        Transaction.getWalletProvider();

    browserProvider = currentBrowserProvider;
    walletSigner = signer;

    walletAddress = address;
    walletChainId = chainId;

    return {
        provider: currentBrowserProvider,
        signer,
        address,
        tokenContract,
        stakingContract
    };
}

export function getWalletSession() {
    walletProvider =
        Transaction.getWalletProvider();

    const session = readAppKitSession();

    return {
        walletProvider,
        rawWalletProvider,
        browserProvider,
        walletSigner,
        walletAddress: session?.address || null,
        walletChainId: session?.chainId ?? null,
        connected: Boolean(session?.address),
        providerReady: Boolean(walletProvider)
    };
}

export function clearWalletSession() {
    Transaction.clearWalletSession();

    walletProvider = null;
    rawWalletProvider = null;

    browserProvider = null;
    walletSigner = null;

    walletAddress = null;
    walletChainId = null;

    providerInitialization = null;

    console.info(
        "[JJS Wallet] Local wallet session cleared."
    );
}

export async function checkWalletConnection() {
    try {
        const session = syncAppKitAccount();

        if (!session?.address) {
            throw new Error(
                "Wallet is not connected."
            );
        }

        if (session.chainId !== CONFIG.chainId) {
            throw new Error(
                "Please switch your wallet to Polygon Mainnet."
            );
        }

        const provider =
            Transaction.getWalletProvider() ||
            await initializeWalletProvider();

        if (!provider) {
            throw new Error(
                "EVM wallet provider is unavailable."
            );
        }

        validateWalletProvider(provider);

        const address =
            await getConnectedAddress(provider);

        if (
            address.toLowerCase() !==
            session.address.toLowerCase()
        ) {
            throw new Error(
                "Wallet account mismatch."
            );
        }

        const chainId =
            await readProviderChainId(provider);

        const currentSession = readAppKitSession();

        if (
            chainId !== CONFIG.chainId ||
            !currentSession?.address ||
            currentSession.chainId !== CONFIG.chainId ||
            currentSession.address.toLowerCase() !==
                address.toLowerCase()
        ) {
            throw new Error(
                "Wallet account or network changed. Please reconnect your wallet."
            );
        }

        walletAddress = address;
        walletChainId = chainId;

        return {
            connected: true,
            address,
            chainId,
            provider
        };

    } catch (error) {
        console.error(
            "[JJS Wallet] Connection check failed:",
            error
        );

        return {
            connected: false,
            address: Wallet.getAddress() || null,
            provider: Transaction.getWalletProvider(),
            error: error?.message ||
                "Wallet connection failed."
        };
    }
}
