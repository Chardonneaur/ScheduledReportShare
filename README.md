# ScheduledReportShare

Adds export, import, and duplication tools for Scheduled Reports — copy reports across sites or between Matomo instances.

> **Warning**
>
> This plugin is experimental and was coded using [Claude Code](https://claude.ai).
> It is provided without any warranty regarding quality, stability, or performance.
> This is a community project and is not officially supported by Matomo.

## Description

Enhances the Scheduled Reports list with three new actions per report:

- **Duplicate** — copies a report to another site within the same Matomo instance via a modal dialog (site and user selectable)
- **Export** — downloads the report configuration as a JSON file for transfer to another Matomo instance
- **Import** — imports a previously exported JSON configuration into one or more target sites

An **Import** button is also added to the toolbar above the reports list, opening a panel where you can paste JSON, pick target sites and users, then import or duplicate in bulk.

## Requirements

- Matomo >= 5.0
- PHP >= 8.1

## Installation

### Manual Installation
1. Download the latest release from GitHub
2. Extract to your `matomo/plugins/` directory as `ScheduledReportShare/`
3. Activate the plugin in Administration → Plugins

## License

GPL v3+. See [LICENSE](LICENSE) for details.
