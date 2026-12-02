# Cloud9 Button Board SD Edit

![Cloud9 Button Board with its USB cable](docs/cloud9-button-board.png)

A [fork of RoseOO’s Cloud9 Button Board module](https://github.com/RoseOO/companion-cloud9-buttonboard) for the Cloud9 / Symphony model 0301.

## What SD Edit changes

- Assign all **32 keys** in Companion’s **Buttons** tab. The eight side keys support the same press, hold and release actions as the 24 LCD keys.
- Assign page navigation in the same grid using Companion’s built-in page buttons. SD Edit removes the original surface settings for page shortcuts, HTTP button targets and LED controls.

## Default button mapping

Use a grid at least **14 columns × 4 rows**. The screenshot shows page 1 with zero surface offset and example side-key labels.

![Default Cloud9 button mapping in Companion. The LCD keys occupy the first two rows, with four side keys in each outer column.](docs/default-button-mapping.png)

- Left keys occupy column **0**, rows **0–3**.
- LCD keys occupy columns **1–12**, rows **0–1**.
- Right keys occupy column **13**, rows **0–3**.

## Install in Companion

Requires **Bitfocus Companion 5.1 or later**. The package bundles its dependencies and installs in standard mode.

1. Download `cloud9-buttonboard-0.3.0.tgz` from the [SD Edit release](https://github.com/Sam-D03/companion-cloud9-buttonboard-SD-EDIT/releases/tag/v0.3.0).
2. In Companion, choose **Modules → Import module package** and select the downloaded `.tgz`.
3. In **Surfaces → Add Surface Integration**, add **Cloud9 Button Board**. If you already have the integration, select **0.3.0** on the existing one.
4. Open **Buttons** and assign your keys. Use **Resize grid to fit** if Companion offers it.

**Upgrading from the original?** Move the existing LCD bindings one column to the right, starting with the rightmost key on each row. Recreate any side-key assignments in columns 0 and 13.
