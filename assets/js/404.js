/**
 * ============================================================
 * Project: josjis-staking
 * File: assets/js/404.js
 * Description: Handles navigation actions on the not-found page.
 * ============================================================
 */

const backButton = document.getElementById("backButton");

if (backButton) {
    backButton.addEventListener("click", () => {
        if (window.history.length > 1) {
            window.history.back();
            return;
        }

        window.location.assign("/");
    });
}
