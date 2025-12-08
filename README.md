# Chatbot Part Scanner

A chatbot application for scanning and managing parts inventory.

## 🚀 Getting Started

### Prerequisites

- Node.js >= 18.0.0
- npm >= 9.0.0

### Installation

1. Clone the repository:
```bash
git clone https://github.com/Alenwuhl/chatbot_partScaneer.git
cd chatbot_partScanner
```

2. Install dependencies:
```bash
npm install
```

### Running the Application

```bash
# Start the application
npm start

# Run in development mode with auto-reload
npm run dev
```

## 📋 Available Scripts

- `npm start` - Run the application
- `npm run dev` - Run in development mode with file watching
- `npm test` - Run tests (not yet implemented)

## 📊 Reporting Quickstart

Generate operational reports (KPIs + vehicle-part pairs) from the database.

### Setup

1. Set `MONGODB_URI` in your `.env` file:
```bash
MONGODB_URI=mongodb://localhost:27017/chatbot
```

2. Verify environment:
```bash
npm run report:env:check
# Should print: [ENV] OK
```

### Generate Reports

```bash
# JSON output to stdout
npm run report:json -- --from=2025-01-01 --to=2025-12-31

# Excel report
npm run report:excel -- --from=2025-01-01 --to=2025-12-31

# Excel for all time
npm run report:excel:now

# Mock data (no database needed)
npm run report:excel:mock
```

### Output Location

Reports are saved to `./reports/`:
```
reports/whatsapp-report-YYYYMMDD-HHmm.xlsx
```

### Testing Email (Dry Run)

```bash
# Test mailer without sending
MAILER_DRY=true npm run report:excel
```

### Full Documentation

See [docs/REPORTING.md](docs/REPORTING.md) for complete documentation including:
- CLI flags and options
- Admin API endpoints
- CI/CD integration
- Troubleshooting

## 🏗️ Project Structure

```
chatbot_partScanner/
├── docs/              # Documentation
├── index.js           # Main entry point
├── package.json       # Project configuration
└── README.md          # This file
```

## 🔧 Configuration

This project uses ES Modules. All JavaScript files use `import/export` syntax.

## 📝 Development Status

This project is in initial setup phase. The basic Node.js environment has been configured and is ready for development.

## 📄 License

ISC

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!

## 📞 Support

For issues and questions, please use the [GitHub Issues](https://github.com/Alenwuhl/chatbot_partScaneer/issues) page.

