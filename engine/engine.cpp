// Downhill bike core: procedural track, terrain, obstacles and bike physics.
// Freestanding C++ compiled straight to wasm32 (see build.sh). No libc: the
// four libm functions are imported from JavaScript Math.
extern "C" {
double sin(double);
double cos(double);
double atan(double);
double atan2(double, double);
}
#define EXPORT(n) extern "C" __attribute__((export_name(n)))

namespace {
constexpr double PI = 3.14159265358979323846, G = 9.81;
constexpr double HALF_W = 5, AXLE = 0.55;
constexpr int MAX_OBS = 4000, JUMPS = 42, DROPS = 8, WALLS = 6, LINES = 4;
constexpr double LINE_W = 2.2, LINE_LEN = 140;

double fabs_(double v) { return __builtin_fabs(v); }
double sqrt_(double v) { return __builtin_sqrt(v); }
double clamp(double v, double a, double b) { return v < a ? a : v > b ? b : v; }
double smooth(double a, double b, double v) {
  double t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
double wrap(double a) { return a - 2 * PI * __builtin_floor((a + PI) / (2 * PI)); }

unsigned rng;
double rnd() {  // xorshift32, 0..1
  rng ^= rng << 13;
  rng ^= rng >> 17;
  rng ^= rng << 5;
  return rng / 4294967296.0;
}

// ---- world. s = distance down the course = -z ----
double ph1, ph2, ph3, courseLength = 1500;
int njumps, ndrops;
// each seed rides as one of three characters: flowing, tight and rocky, steep with big air
struct Style { double slope, twist, jumpMin, jumpVar, rocks, treeStep; };
constexpr Style STYLES[3] = {{0.19, 0.85, 0.8, 0.7, 0.12, 2.5},
                             {0.21, 1.25, 0.7, 0.6, 0.45, 1.8},
                             {0.24, 1.0, 1.1, 0.9, 0.2, 2.2}};
Style st = STYLES[0];
double bossAt;  // s of the boss jump, 0 when the course has none
int wet, perk;  // perk: 1 tyres (grip), 2 armour (harder to crash), 3 spin (faster air rotation)
int assist;     // forgiving landings
int bike;       // 0 enduro (all-round), 1 downhill (planted and fast), 2 hardtail (lively)
struct Frame { double grip, drag, pedal, spin, tough, pump, hop, rough; };
const Frame FRAMES[3] = {{1, 1, 4.5, 1, 1, 2, 1, 1.8},
                         {1.12, 0.9, 4.0, 0.88, 1.15, 2, 1, 1.3},
                         {0.94, 1.04, 5.3, 1.15, 0.88, 2.6, 1.08, 2.4}};
enum { KICKER, TABLE, GAP };
struct Jump { double s, h; int type; } jumps[JUMPS];
struct Drop { double s, h; } drops[DROPS];
struct Wall { double s, side; } walls[WALLS];  // wooden wall rides on the outside of the sharpest bends
int nwalls;
struct Line { double from, x0, x1; } lines[LINES];  // narrow shortcuts straight across a bend
int nlines;
double centre(double s);
// leaves and rejoins the trail tangentially, straightening most of the bend between
double lineXAt(const Line& l, double s) {
  double t = (s - l.from) / LINE_LEN, c = centre(s);
  return c + 0.8 * smooth(0, 0.45, t) * (1 - smooth(0.55, 1, t)) * (l.x0 + (l.x1 - l.x0) * t - c);
}
// metres outside the nearest shortcut line, large when there is none here
double offLine(double s, double x) {
  double best = 1e9;
  for (int i = 0; i < nlines; i++) {
    double t = (s - lines[i].from) / LINE_LEN;
    if (t < 0 || t > 1) continue;
    double e = fabs_(x - lineXAt(lines[i], s)) - LINE_W;
    if (e < best) best = e;
  }
  return best;
}
double feat[(JUMPS + DROPS + WALLS + LINES) * 4];  // type (0 kicker, 1 table, 2 gap, 3 ledge, 4 wall), s, height, side
bool woodJump(int i) { return i % 3 == 1; }
// how far up wall w a point is: metres past the foot of the wall, 0 when not on it
double onWall(const Wall& w, double s, double d, double& window) {
  window = smooth(w.s - 20, w.s - 9, s) * (1 - smooth(w.s + 9, w.s + 20, s));
  double e = d * w.side - 1.5;
  return window > 0 && e > 0 ? e : 0;
}
double obs[MAX_OBS * 4];  // x, z, radius, type (0 tree, 1 rock)
int nobs;

double winding(double s) {
  double in = smooth(0, 60, s);
  return in * st.twist * (22 * sin(s / 70 + ph1) + 9 * sin(s / 27 + ph2));
}
double centre(double s) {
  double c = winding(s);
  if (bossAt > 0) {  // the boss flies straight: ease the trail onto its own tangent there
    double k = smooth(bossAt - 90, bossAt - 20, s) * (1 - smooth(bossAt + 45, bossAt + 100, s));
    if (k > 0) {
      double at = bossAt + 10, tangent = winding(at) + (winding(at + 1) - winding(at - 1)) / 2 * (s - at);
      c += (tangent - c) * k;
    }
  }
  return c;
}
double centreCurve(double s) {  // second derivative, drives banking
  return (centre(s + 2) - 2 * centre(s) + centre(s - 2)) / 4;
}
double features(double s) {  // jumps and rollers on the trail
  double h = 0;
  for (int i = 0; i < njumps; i++) {
    const Jump& j = jumps[i];
    double u = s - j.s;
    double pit = bossAt > 0 && j.s == bossAt ? 20 : 12;  // far end of the ditch
    if (u < -8 || u > pit + 2) continue;
    if (u < 0) h += j.h * (u + 8) * (u + 8) / 64;
    else if (j.type == TABLE) h += j.h * (1 - smooth(5, 13, u));
    else {
      if (u < 1.5) h += j.h * (1 - u / 1.5);
      // a ditch to clear; the far side is shallow enough to pedal out of
      if (j.type == GAP) h -= 1.4 * smooth(1.5, 2.8, u) * (1 - smooth(pit / 2, pit, u));
    }
  }
  // two roller sections
  double r = smooth(330, 345, s) * (1 - smooth(385, 400, s)) +
             smooth(940, 955, s) * (1 - smooth(995, 1010, s));
  return h + r * 0.22 * sin(s * 2 * PI / 7);
}
double heightAt(double x, double z) {
  double s = -z, d = x - centre(s);
  double h = -st.slope * s - 4 * sin(s / 60 + ph3) + 4 * sin(ph3);
  for (int i = 0; i < ndrops; i++) h -= drops[i].h * smooth(drops[i].s, drops[i].s + 1.2, s);  // rock ledges
  h -= clamp(centreCurve(s) * 16, -0.28, 0.28) * clamp(d, -7, 7);  // berms
  if (bossAt > 0) h -= 4 * smooth(bossAt + 12, bossAt + 55, s);  // steep landing, so the big air is survivable
  for (int i = 0; i < nwalls; i++) {
    double window, up = onWall(walls[i], s, d, window);
    double rise = 0.12 * up * up;
    h += window * (rise < 3.2 ? rise : 3.2);
  }
  double e = fabs_(d) - HALF_W;
  h += features(s) * (1 - smooth(-1, 1, e));
  double side = offLine(s, x);
  if (side < 2) {
    for (int i = 0; i < nlines; i++) {
      double u = s - lines[i].from - LINE_LEN / 2;
      if (u > -8 && u < 2) h += (u < 0 ? 1.2 * (u + 8) * (u + 8) / 64 : u < 1.5 ? 1.2 * (1 - u / 1.5) : 0) *
                              (1 - smooth(-1, 1, side));
    }
  }
  if (side < e) e = side;
  if (e > 0) {
    double c = e < 30 ? e : 30;
    h += 0.012 * c * c + smooth(0, 5, e) * 1.6 * sin(x * 0.23 + z * 0.13) * sin(z * 0.17 - x * 0.11);
  }
  return h;
}

// ---- bike ----
struct Bike {
  double x, y, z, vx, vy, vz, yaw, pitch, roll, charge, airTime, airYaw, airPitch, crashTime;
  double slip, manual, tapAge, cvx, cvy, cvz;  // tapAge: s since jump was pressed mid-air
  int air, crashed, finished, pumps, sketchies, jumpHeld, steerHeld, leanHeld;
  double steer;  // eased stick position used on the ground
} b;
double out[28];

int surfaceAt(double s, double d) {  // 0 dirt, 1 grass, 2 wood
  for (int i = 0; i < nwalls; i++) {
    double window;
    if (onWall(walls[i], s, d, window) > 0.8 && window > 0.5 && fabs_(d) < 9) return 2;
  }
  if (fabs_(d) > HALF_W) return offLine(s, centre(s) + d) > 0 ? 1 : 0;
  for (int i = 0; i < njumps; i++)
    if (woodJump(i) && s > jumps[i].s - 8 && s < jumps[i].s + 0.5) return 2;
  return 0;
}

// sideways slope of the ground under the bike, + when it rises to the right
double bankAngle(double x, double z, double yaw) {
  double rx = cos(yaw) * 0.3, rz = -sin(yaw) * 0.3;
  return atan((heightAt(x + rx, z + rz) - heightAt(x - rx, z - rz)) / 0.6);
}

double slopePitch(double x, double z, double yaw) {
  double fx = -sin(yaw) * AXLE, fz = -cos(yaw) * AXLE;
  return atan((heightAt(x + fx, z + fz) - heightAt(x - fx, z - fz)) / (2 * AXLE));
}

void place(double s) {
  b = Bike{};
  b.z = -s;
  b.x = centre(s);
  b.y = heightAt(b.x, b.z);
  b.yaw = -atan((centre(s + 2) - centre(s - 2)) / 4);
  b.pitch = slopePitch(b.x, b.z, b.yaw);
}

// back on the trail after a fall: rolling, and past any ditch you fell into
void recover() {
  double s = clamp(-b.z, 0, courseLength - 5);
  for (const Jump& j : jumps)  // unused slots are far behind the start
    {
    double past = j.s + (bossAt > 0 && j.s == bossAt ? 21 : 13);
    if (j.type == GAP && s > j.s - 2 && s < past) s = past;
  }
  int pumps = b.pumps, sketchies = b.sketchies;
  place(s);
  b.pumps = pumps;
  b.sketchies = sketchies;
  b.vx = -sin(b.yaw) * 5;
  b.vz = -cos(b.yaw) * 5;
  b.vy = (heightAt(b.x + b.vx * 0.01, b.z + b.vz * 0.01) - b.y) / 0.01;
}

void crash() {
  if (b.crashed) return;
  b.cvx = b.vx;  // how hard we went down, for the ragdoll
  b.cvy = b.vy;
  b.cvz = b.vz;
  b.manual = 0;
  b.crashed = 1;
  b.crashTime = 0;
}

void substep(double dt, double steer, double throttle, double brake, int jump, double lean) {
  if (b.crashed) {
    b.crashTime += dt;
    steer = throttle = lean = 0;
    brake = 1;
    jump = 0;
    if (b.crashTime > 2.5) {  // back on the trail where we fell
      recover();
      return;
    }
  }
  if (-b.z >= courseLength) {
    b.finished = 1;
    throttle = 0;
    brake = 0.6;
  }
  double off = fabs_(b.x - centre(-b.z)) - HALF_W;
  double rough = off > 0 && offLine(-b.z, b.x) > 0 ? off : 0;  // the shortcuts ride like trail

  if (!b.air) {
    double e = 0.25;
    double gx = (heightAt(b.x + e, b.z) - heightAt(b.x - e, b.z)) / (2 * e);
    double gz = (heightAt(b.x, b.z + e) - heightAt(b.x, b.z - e)) / (2 * e);
    double n2 = 1 + gx * gx + gz * gz;
    b.vx -= G * gx / n2 * dt;
    b.vz -= G * gz / n2 * dt;

    double fx = -sin(b.yaw), fz = -cos(b.yaw);
    double v = sqrt_(b.vx * b.vx + b.vz * b.vz);
    const Frame& f = FRAMES[bike];
    double grip = (rough > 0 ? 6 : 11) * (1 - 0.35 * brake) * f.grip;
    if (wet) grip *= surfaceAt(-b.z, b.x - centre(-b.z)) == 2 ? 0.6 : 0.75;
    if (perk == 1) grip *= 1.2;

    // ease in so key taps are not twitchy, let go faster than turn in
    double rate = fabs_(steer) > fabs_(b.steer) ? 9 : 16;
    b.steer += (steer - b.steer) * clamp(rate * dt, 0, 1);
    double turn = b.steer * clamp(grip * 1.2 / (v > 0.1 ? v : 0.1), 0, clamp(v * 0.5, 1, 2.2));
    turn *= 1 + 0.9 * brake;  // trail braking swings the rear around
    b.yaw -= turn * dt;

    // tyres pull velocity toward the heading (or away from it when rolling back)
    if (v > 0.05) {
      double dir = atan2(-b.vx, -b.vz);
      double err = wrap(b.yaw - dir);
      if (fabs_(err) > PI / 2) err = wrap(err - PI);
      double maxTurn = grip / (v > 1 ? v : 1) * dt;
      dir += clamp(err, -maxTurn, maxTurn);
      double along = b.vx * fx + b.vz * fz;
      double accel = 0;
      if (along >= -0.5 && throttle > 0 && v < 13) accel += throttle * f.pedal * (1 - v / 13);
      double air = lean > 0 ? 0.004 - 0.0018 * lean : 0.004;  // weight forward tucks
      double drag = air * f.drag * v * v + (rough > 0 ? f.rough : 0.12) + brake * (wet ? 6.5 : 9) + fabs_(err) * 3;
      double nv = v + (accel - drag) * dt;
      if (nv < 0) nv = 0;
      b.vx = -sin(dir) * nv;
      b.vz = -cos(dir) * nv;
      v = nv;
    } else if (throttle > 0) {
      b.vx += fx * throttle * f.pedal * dt;
      b.vz += fz * throttle * f.pedal * dt;
    }

    // lean into the turn, on top of the camber of berms and walls
    double want = clamp(clamp(-atan(v * turn / G), -0.75, 0.75) + bankAngle(b.x, b.z, b.yaw), -1.1, 1.1);
    b.roll += (want - b.roll) * clamp(8 * dt, 0, 1);

    // hold jump to crouch, release to hop
    if (jump) b.charge = clamp(b.charge + dt * 2.5, 0, 1);
    double hop = !jump && b.jumpHeld ? (2 + 2 * b.charge) * f.hop : 0;
    if (!jump) b.charge = 0;

    double nx = b.x + b.vx * dt, nz = b.z + b.vz * dt;
    double ground = heightAt(nx, nz);
    double ballistic = b.y + (b.vy + hop) * dt - 0.5 * G * dt * dt;
    if (!b.crashed && (hop > 0 || ballistic > ground + 0.004)) {
      b.air = 1;
      b.airTime = b.airYaw = b.airPitch = 0;
      b.tapAge = 9;
      b.vy += hop - G * dt;
      b.y = ballistic;
      b.steerHeld = steer != 0;
      b.leanHeld = lean != 0;
    } else {
      b.vy = (ground - b.y) / dt;
      b.y = ground;
      // weight right back while rolling lifts the front wheel
      int wheelie = lean < -0.7 && v > 3 && !b.crashed;
      b.manual = wheelie ? b.manual + dt : 0;
      double target = slopePitch(nx, nz, b.yaw) - lean * 0.12 + (wheelie ? 0.42 : 0);
      b.pitch += wrap(target - b.pitch) * clamp(14 * dt, 0, 1);
    }
    b.x = nx;
    b.z = nz;
  } else {
    b.airTime += dt;
    b.manual = 0;
    b.tapAge += dt;
    if (jump && !b.jumpHeld && b.airTime > 0.3) b.tapAge = 0;
    // released a moment after the lip: still counts as a hop
    if (!jump && b.jumpHeld && b.airTime < 0.15 && !b.crashed) {
      b.vy += (2 + 2 * b.charge) * FRAMES[bike].hop;
      b.charge = 0;
    }
    b.vy -= (G + 0.002 * b.vy * fabs_(b.vy)) * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    // steering held through take-off must be released once before it spins
    if (steer == 0) b.steerHeld = 0;
    if (b.steerHeld) steer = 0;
    // same for lean, so tucking off a lip does not flip
    if (lean == 0) b.leanHeld = 0;
    if (b.leanHeld) lean = 0;
    double quick = (perk == 3 ? 1.25 : 1) * FRAMES[bike].spin;
    double dyaw = -steer * 5.5 * quick * dt, dp = -lean * 4.2 * quick * dt;
    b.yaw += dyaw;
    b.airYaw += dyaw;
    b.pitch += dp;
    b.airPitch += dp;
    // hands off: settle toward the landing so plain jumps stay forgiving
    if (steer == 0 && b.airTime > 0.15) {
      double dir = atan2(-b.vx, -b.vz);
      b.yaw += clamp(wrap(dir - b.yaw), -1.2 * dt, 1.2 * dt);
    }
    if (lean == 0) {
      double land = slopePitch(b.x, b.z, b.yaw);
      double settle = assist ? 2.5 : 1.1;
      b.pitch += clamp(wrap(land - b.pitch), -settle * dt, settle * dt);
    }
    b.roll *= 1 - clamp(3 * dt, 0, 1);

    double ground = heightAt(b.x, b.z);
    if (b.y <= ground) {
      double e = 0.25;
      double gx = (heightAt(b.x + e, b.z) - heightAt(b.x - e, b.z)) / (2 * e);
      double gz = (heightAt(b.x, b.z + e) - heightAt(b.x, b.z - e)) / (2 * e);
      double impact = (gx * b.vx + gz * b.vz - b.vy) / sqrt_(1 + gx * gx + gz * gz);
      double pitchErr = fabs_(wrap(b.pitch - slopePitch(b.x, b.z, b.yaw)));
      double yawErr = fabs_(wrap(b.yaw - atan2(-b.vx, -b.vz)));
      b.y = ground;
      b.vy = gx * b.vx + gz * b.vz;
      b.air = 0;
      double tough = (perk == 2 ? 1.25 : 1) * (assist ? 1.5 : 1) * FRAMES[bike].tough;
      if (b.airTime > 0.2 && (impact > 12 * tough || pitchErr > 0.75 * tough || yawErr > 0.9 * tough)) crash();
      else {
        double keep = 1 - 0.15 * clamp(pitchErr + yawErr, 0, 1);
        // tap jump just before a tidy touchdown to pump out of it
        if (b.tapAge < 0.25 && pitchErr < 0.3 && yawErr < 0.35 && !b.crashed) {
          double v = sqrt_(b.vx * b.vx + b.vz * b.vz) + 1e-9;
          keep *= 1 + FRAMES[bike].pump / v;
          b.pumps++;
        }
        // ridden out, but only just: costs more speed
        if (b.airTime > 0.2 && (pitchErr > 0.45 || yawErr > 0.55)) {
          keep *= 0.85;
          b.sketchies++;
        }
        b.vx *= keep;
        b.vz *= keep;
      }
    }
  }
  b.jumpHeld = jump;
  double v2 = b.vx * b.vx + b.vz * b.vz;
  b.slip = !b.air && v2 > 4 ? wrap(b.yaw - atan2(-b.vx, -b.vz)) : 0;

  for (int i = 0; i < nobs; i++) {
    const double* o = &obs[i * 4];
    double dx = b.x - o[0], dz = b.z - o[1], r = o[2] + 0.25;
    double d2 = dx * dx + dz * dz;
    if (d2 >= r * r || b.y - heightAt(o[0], o[1]) > (o[3] ? o[2] : 6)) continue;
    double d = sqrt_(d2) + 1e-9;
    b.x = o[0] + dx / d * r;
    b.z = o[1] + dz / d * r;
    double into = -(b.vx * dx + b.vz * dz) / d;
    if (into > (perk == 2 ? 6 : 4)) crash();
    if (into > 0) {
      b.vx += dx / d * into;
      b.vz += dz / d * into;
    }
  }
  if (off > 40) crash();
}

void addObstacle(double s, double side, double r, int type) {
  if (nobs >= MAX_OBS || offLine(s, centre(s) + side) < r + 1.8) return;  // room to run wide on shortcuts
  double* o = &obs[nobs++ * 4];
  o[0] = centre(s) + side;
  o[1] = -s;
  o[2] = r;
  o[3] = type;
}
}  // namespace

EXPORT("setPerk") void setPerk(int p) { perk = p; }
EXPORT("setBike") void setBike(int i) { bike = i >= 0 && i < 3 ? i : 0; }
EXPORT("setAssist") void setAssist(int on) { assist = on; }
EXPORT("init") void init(unsigned seed, int style, double length, int boss, int rain) {
  rng = seed * 2654435761u + 1;
  if (!rng) rng = 1;
  for (int i = 0; i < 8; i++) rnd();
  st = STYLES[style >= 0 && style < 3 ? style : (seed - 1) % 3];
  courseLength = clamp(length, 600, 3000);
  ph1 = rnd() * 2 * PI;
  ph2 = rnd() * 2 * PI;
  ph3 = rnd() * 2 * PI;
  wet = rain;
  bossAt = boss ? courseLength - 90 : 0;
  njumps = (int)((courseLength - 100) / 70);
  for (auto& j : jumps) j = {-1000, 0, TABLE};
  for (int i = 0; i < njumps; i++)
    jumps[i] = {90 + i * 70 + rnd() * 25, st.jumpMin + rnd() * st.jumpVar, (int)(rnd() * 3)};
  jumps[0].type = TABLE;  // a friendly first one
  if (bossAt > 0) {  // the last jump becomes a huge gap, with a clear run-up
    while (njumps > 1 && jumps[njumps - 1].s > bossAt - 120) jumps[--njumps] = {-1000, 0, TABLE};
    jumps[njumps++] = {bossAt, 2.4, GAP};
  }
  ndrops = 0;
  for (int j = 2; j + 1 < njumps && ndrops < DROPS; j += 5) {  // ledges halfway between two jumps
    drops[ndrops++] = {(jumps[j].s + jumps[j + 1].s) / 2, 0.9 + rnd() * 0.7};
  }
  nobs = 0;
  // pick the sharpest bends, well apart: about one every 500 m
  nwalls = 0;
  for (int i = 0; i < (int)(courseLength / 500) && i < WALLS; i++) {
    double best = 0, at = 0;
    for (double s = 160; s < courseLength - (boss ? 200 : 80); s += 5) {
      bool near = false;
      for (int k = 0; k < nwalls; k++) near |= fabs_(walls[k].s - s) < 220;
      if (!near && fabs_(centreCurve(s)) > best) best = fabs_(centreCurve(s)), at = s;
    }
    if (best > 0) walls[nwalls++] = {at, centreCurve(at) > 0 ? -1.0 : 1.0};
  }
  // shortcuts across the bends that wander furthest from a straight line
  nlines = 0;
  for (int i = 0; i < (int)(courseLength / 500) && i < LINES; i++) {
    double best = 6, at = 0;
    for (double s = 150; s < courseLength - LINE_LEN - (boss ? 190 : 60); s += 5) {
      bool near = false;
      for (int k = 0; k < nlines; k++) near |= fabs_(lines[k].from - s) < 220;
      double bow = fabs_(centre(s + LINE_LEN / 2) - (centre(s) + centre(s + LINE_LEN)) / 2);
      if (!near && bow > best && bow < 14) best = bow, at = s;
    }
    if (at > 0) lines[nlines++] = {at, centre(at), centre(at + LINE_LEN)};
  }
  for (double s = -20; s < courseLength + 80; s += st.treeStep) {
    double side = rnd() < 0.5 ? -1 : 1;
    addObstacle(s, side * (HALF_W + 3 + rnd() * 28), 0.3 + rnd() * 0.25, 0);
    if (rnd() < st.rocks) {
      double offset = -side * (HALF_W + 0.6 + rnd() * 3), size = 0.4 + rnd() * 0.5, window;
      bool blocked = false;
      for (int i = 0; i < nwalls; i++) blocked |= onWall(walls[i], s + 1, offset, window) > 0;
      if (!blocked) addObstacle(s + 1, offset, size, 1);
    }
  }
  place(0);
}
EXPORT("features") double* featureList() {
  int n = 0;
  auto add = [&](double type, double s, double h, double side) {
    feat[n++] = type, feat[n++] = s, feat[n++] = h, feat[n++] = side;
  };
  for (int i = 0; i < njumps; i++) add(jumps[i].type, jumps[i].s, jumps[i].h, woodJump(i));
  for (int i = 0; i < ndrops; i++) add(3, drops[i].s, drops[i].h, 0);
  for (int i = 0; i < nwalls; i++) add(4, walls[i].s, 3.2, walls[i].side);
  for (int i = 0; i < nlines; i++) add(5, lines[i].from, LINE_LEN, 0);
  return feat;
}
EXPORT("featureCount") int featureCount() { return njumps + ndrops + nwalls + nlines; }
EXPORT("lineX") double lineX(int i, double s) {
  return i >= 0 && i < nlines ? lineXAt(lines[i], clamp(s, lines[i].from, lines[i].from + LINE_LEN)) : centre(s);
}
EXPORT("reset") void reset() { place(0); }
EXPORT("respawn") void respawn() { recover(); }
EXPORT("height") double height(double x, double z) { return heightAt(x, z); }
EXPORT("centre") double centreX(double s) { return centre(s); }
EXPORT("length") double length() { return courseLength; }
EXPORT("halfWidth") double halfWidth() { return HALF_W; }
EXPORT("obstacles") double* obstacles() { return obs; }
EXPORT("obstacleCount") int obstacleCount() { return nobs; }

EXPORT("step")
void step(double dt, double steer, double throttle, double brake, int jump, double lean) {
  if (!(dt > 0)) return;
  dt = clamp(dt, 0, 0.1);
  int n = (int)(dt * 240) + 1;
  for (int i = 0; i < n; i++)
    substep(dt / n, clamp(steer, -1, 1), clamp(throttle, 0, 1), clamp(brake, 0, 1), jump, clamp(lean, -1, 1));
}

// layout read by src/engine.js
EXPORT("state") double* state() {
  double cy = cos(b.yaw / 2), sy = sin(b.yaw / 2), cp = cos(b.pitch / 2), sp = sin(b.pitch / 2),
         cr = cos(b.roll / 2), sr = sin(b.roll / 2);
  double v[28] = {b.x, b.y, b.z,
                  // yaw (Y) * pitch (X) * roll (Z)
                  cy * sp * cr + sy * cp * sr, sy * cp * cr - cy * sp * sr,
                  cy * cp * sr - sy * sp * cr, cy * cp * cr + sy * sp * sr,
                  b.vx, b.vy, b.vz, sqrt_(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz),
                  (double)b.air, (double)b.crashed, (double)b.finished,
                  clamp(-b.z / courseLength, 0, 1), b.air ? b.airTime : 0, b.airYaw, b.airPitch,
                  b.charge, (double)surfaceAt(-b.z, b.x - centre(-b.z)), b.slip, (double)b.pumps, b.manual,
                  b.cvx, b.cvy, b.cvz, (double)b.sketchies, 0};
  for (int i = 0; i < 28; i++) out[i] = v[i];
  return out;
}
