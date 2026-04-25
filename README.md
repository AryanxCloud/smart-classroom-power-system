# SmartGrid — Smart Classroom Power Switch System

## Quick Start

```bash
pip install flask
cd smart_classroom
python app.py
```
Open: http://localhost:5000

## File Structure
```
smart_classroom/
├── app.py                    # Flask backend
├── sample_timetable.csv      # Test data
├── templates/
│   ├── index.html            # Upload page
│   ├── dashboard.html        # Main dashboard
│   ├── admin.html            # Admin panel
│   └── login.html            # Admin login
└── static/
    ├── dashboard.js          # Simulation engine + chart + export
    └── admin.js              # Admin override controls
```

## CSV Format
```
Room,Start Time,End Time
Lab A,09:00,11:00
Room 101,10:00,12:00
```

## Admin Credentials
- Username: admin
- Password: admin123

## Simulation Speeds
| Speed | Meaning |
|-------|---------|
| 1x | Real time |
| 10x | 10 min = 1 min |
| 60x | 1 hour = 1 min |
| Day/10s | Full day in 10 seconds |

## Energy Formula
Energy (kWh) = Power (W) × Time (h) / 1000
- Lights: 200W
- Fans: 300W
- Total per room: 500W
