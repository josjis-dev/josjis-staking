/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/shared-layout.js
 * Description: Mounts shared JosJis navigation and footer.
 * ============================================================
 */

import {
    configReady,
    getConfig
} from "https://code.josjis.dev/config/config-loader.js";

import {
    mountHeader
} from "https://code.josjis.dev/components/header.js";

import {
    mountFooter
} from "https://code.josjis.dev/components/footer.js";

function requireTarget(selector) {
    const target = document.querySelector(selector);

    if (!target) {
        throw new Error(
            `Required shared layout target is missing: ${selector}`
        );
    }

    return target;
}

function requireURL(app, key) {
    const value = app?.[key];

    if (typeof value !== "string" || !value.trim()) {
        throw new Error(
            `Missing central application URL: app.${key}`
        );
    }

    const url = new URL(value);

    if (url.protocol !== "https:") {
        throw new Error(
            `Invalid central application URL: app.${key}`
        );
    }

    return url.href;
}

async function initializeSharedLayout() {
    await configReady;

    const config = getConfig();
    const app = config.app;
    const network = config.network;

    const websiteUrl = requireURL(app, "websiteUrl");
    const appUrl = requireURL(app, "appUrl");
    const stakingUrl = requireURL(app, "stakingUrl");
    const liquidityUrl = requireURL(app, "liquidityUrl");
    const docsUrl = requireURL(app, "docsUrl");
    const appKitIcon = config.appKit?.metadata?.icons?.[0];

    if (typeof appKitIcon !== "string" || !appKitIcon.trim()) {
        throw new Error("Missing central application icon URL.");
    }

    const faviconUrl = new URL(appKitIcon);

    if (faviconUrl.protocol !== "https:") {
        throw new Error("Invalid central application icon URL.");
    }

    const canonical = document.querySelector('link[rel="canonical"]');

    if (canonical) {
        canonical.href = new URL(window.location.pathname, stakingUrl).href;
    }

    const favicon = document.querySelector("[data-josjis-favicon]");

    if (favicon) {
        favicon.href = faviconUrl.href;
    }

    document.querySelectorAll('[data-josjis-url="appUrl"]').forEach(link => {
        link.href = appUrl;
    });

    document.querySelectorAll('[data-josjis-url="websiteUrl"]').forEach(link => {
        link.href = websiteUrl;
    });

    if (
        !network ||
        typeof network.name !== "string" ||
        !Number.isSafeInteger(Number(network.chainId))
    ) {
        throw new Error(
            "Central network configuration is incomplete."
        );
    }

    const networkName = document.querySelector(
        '[data-josjis-config="network.name"]'
    );

    if (networkName) {
        networkName.textContent = network.name;
    }

    const networkChainId = document.getElementById(
        "networkChainId"
    );

    if (networkChainId) {
        networkChainId.textContent =
            `Chain ID: ${network.chainId}`;
    }

    mountHeader(
        requireTarget("[data-josjis-header]"),
        { mode: "staking" }
    );

    mountFooter(
        requireTarget("[data-josjis-staking-footer]"),
        {
            brandLabel: "josjis",
            description: app.description || "",
            links: [
                {
                    label: "App Home",
                    href: appUrl,
                    external: true
                },
                {
                    label: "Staking",
                    href: stakingUrl
                },
                {
                    label: "Liquidity",
                    href: liquidityUrl,
                    external: true
                },
                {
                    label: "Official Website",
                    href: websiteUrl,
                    external: true
                },
                {
                    label: "Documentation",
                    href: docsUrl,
                    external: true
                }
            ]
        }
    );

    document.documentElement.dataset.josjisLayoutReady = "true";
}

initializeSharedLayout().catch(error => {
    console.error(
        "[josjis-staking] Shared layout initialization failed:",
        error
    );

    document.documentElement.dataset.josjisLayoutReady = "false";
});
