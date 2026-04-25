from flask import Flask, render_template, request, jsonify, redirect, url_for, session
import csv
import io
from datetime import datetime, timedelta

app = Flask(__name__)
app.secret_key = 'smartclassroom_secret_2024'

# Global state
timetable = []
manual_overrides = {}  # room -> {'mode': 'MANUAL'/'AUTO', 'state': True/False}

LIGHTS_WATTS = 200
FANS_WATTS = 300
TOTAL_DEVICE_WATTS = LIGHTS_WATTS + FANS_WATTS

def parse_time(t_str):
    for fmt in ('%H:%M', '%I:%M %p', '%I:%M%p'):
        try:
            return datetime.strptime(t_str.strip(), fmt).time()
        except ValueError:
            continue
    raise ValueError(f"Cannot parse time: {t_str}")

def get_room_status(room, current_time):
    if room in manual_overrides and manual_overrides[room]['mode'] == 'MANUAL':
        active = manual_overrides[room]['state']
        return {
            'active': active,
            'mode': 'MANUAL',
            'override': True,
            'slot': None
        }
    for entry in timetable:
        if entry['room'] == room:
            if entry['start'] <= current_time <= entry['end']:
                return {
                    'active': True,
                    'mode': 'AUTO',
                    'override': False,
                    'slot': f"{entry['start'].strftime('%H:%M')} - {entry['end'].strftime('%H:%M')}"
                }
    return {'active': False, 'mode': 'AUTO', 'override': False, 'slot': None}

def calculate_energy(active, duration_hours):
    if not active:
        return 0
    return (TOTAL_DEVICE_WATTS * duration_hours) / 1000

@app.route('/')
def index():
    return render_template('index.html', has_data=len(timetable) > 0)

@app.route('/upload', methods=['POST'])
def upload():
    global timetable
    f = request.files.get('timetable')
    if not f:
        return redirect(url_for('index'))
    content = f.read().decode('utf-8')
    reader = csv.DictReader(io.StringIO(content))
    timetable = []
    for row in reader:
        try:
            timetable.append({
                'room': row['Room'].strip(),
                'start': parse_time(row['Start Time']),
                'end': parse_time(row['End Time'])
            })
        except Exception:
            continue
    return redirect(url_for('dashboard'))

@app.route('/dashboard')
def dashboard():
    if not timetable:
        return redirect(url_for('index'))
    return render_template('dashboard.html')

@app.route('/api/status')
def api_status():
    sim_time_str = request.args.get('sim_time')
    if sim_time_str:
        try:
            current_time = datetime.strptime(sim_time_str, '%H:%M:%S').time()
        except Exception:
            current_time = datetime.now().time()
    else:
        current_time = datetime.now().time()

    rooms = list({e['room'] for e in timetable})
    rooms.sort()
    result = []
    total_energy = 0

    for room in rooms:
        status = get_room_status(room, current_time)
        # Calculate energy for active slots
        energy = 0
        slots = []
        for entry in timetable:
            if entry['room'] == room:
                slots.append({
                    'start': entry['start'].strftime('%H:%M'),
                    'end': entry['end'].strftime('%H:%M'),
                    'start_mins': entry['start'].hour * 60 + entry['start'].minute,
                    'end_mins': entry['end'].hour * 60 + entry['end'].minute
                })
                if status['active']:
                    duration = (datetime.combine(datetime.today(), entry['end']) -
                                datetime.combine(datetime.today(), entry['start'])).seconds / 3600
                    energy += calculate_energy(True, duration)
        total_energy += energy
        result.append({
            'room': room,
            'active': status['active'],
            'mode': status['mode'],
            'override': status['override'],
            'lights': status['active'],
            'fans': status['active'],
            'energy_kwh': round(energy, 3),
            'slot': status['slot'],
            'slots': slots
        })

    active_count = sum(1 for r in result if r['active'])
    return jsonify({
        'rooms': result,
        'summary': {
            'total': len(result),
            'active': active_count,
            'vacant': len(result) - active_count,
            'total_energy': round(total_energy, 3)
        },
        'current_time': current_time.strftime('%H:%M:%S')
    })

@app.route('/api/timetable')
def api_timetable():
    data = []
    for entry in timetable:
        data.append({
            'room': entry['room'],
            'start': entry['start'].strftime('%H:%M'),
            'end': entry['end'].strftime('%H:%M')
        })
    return jsonify(data)

@app.route('/admin')
def admin():
    if not session.get('admin_logged_in'):
        return render_template('login.html')
    return render_template('admin.html')

@app.route('/admin/login', methods=['POST'])
def admin_login():
    username = request.form.get('username')
    password = request.form.get('password')
    if username == 'admin' and password == 'admin123':
        session['admin_logged_in'] = True
        return redirect(url_for('admin'))
    return render_template('login.html', error='Invalid credentials')

@app.route('/admin/logout')
def admin_logout():
    session.pop('admin_logged_in', None)
    return redirect(url_for('index'))

@app.route('/api/override', methods=['POST'])
def override():
    if not session.get('admin_logged_in'):
        return jsonify({'error': 'Unauthorized'}), 401
    data = request.json
    room = data.get('room')
    mode = data.get('mode', 'AUTO')
    state = data.get('state', False)
    if mode == 'AUTO':
        manual_overrides.pop(room, None)
    else:
        manual_overrides[room] = {'mode': 'MANUAL', 'state': state}
    return jsonify({'success': True, 'room': room, 'mode': mode, 'state': state})

@app.route('/api/overrides')
def get_overrides():
    return jsonify(manual_overrides)

if __name__ == '__main__':
    app.run(debug=True)
