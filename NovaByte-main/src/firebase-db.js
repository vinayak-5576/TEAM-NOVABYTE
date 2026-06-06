/**
 * Dual-Mode Database Service (Firebase + LocalStorage Mock Fallback)
 * Athlete Recovery System MVP
 */

// Global state for database service
let isFirebaseMode = false;
let authInstance = null;
let firestoreInstance = null;

// Helper to reliably parse dates for sorting (handles both YYYY-MM-DD and DD-MM-YYYY)
function parseSortDate(dateStr) {
  if (!dateStr) return 0;
  const parts = dateStr.split('-');
  if (parts.length === 3 && parts[2].length === 4) {
    // It's DD-MM-YYYY -> Convert to YYYY-MM-DD to be parseable by JS
    return new Date(`${parts[2]}-${parts[1]}-${parts[0]}`).getTime();
  }
  return new Date(dateStr).getTime();
}

// LocalStorage Keys
const USERS_KEY = "athlete_recovery_users";
const WORKOUTS_KEY = "athlete_recovery_workouts";
const CONFIG_KEY = "athlete_recovery_firebase_config";

// --- MOCK DATABASE IMPLEMENTATION (LocalStorage Fallback) ---

const mockDb = {
  // Simple CSV parser that handles quotes and commas
  parseCSV(text) {
    const lines = text.split('\n');
    if (lines.length === 0) return [];

    // Clean headers
    const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
    const rows = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;

      const values = [];
      let insideQuotes = false;
      let currentValue = '';

      for (let j = 0; j < line.length; j++) {
        const char = line[j];
        if (char === '"') {
          insideQuotes = !insideQuotes;
        } else if (char === ',' && !insideQuotes) {
          values.push(currentValue.trim());
          currentValue = '';
        } else {
          currentValue += char;
        }
      }
      values.push(currentValue.trim());

      const row = {};
      headers.forEach((header, idx) => {
        let val = values[idx] ? values[idx].replace(/^"|"$/g, '') : '';
        row[header] = val;
      });
      rows.push(row);
    }
    return rows;
  },

  // Seed data from CSV if local storage is empty
  async seedFromCSV() {
    try {
      const workouts = localStorage.getItem(WORKOUTS_KEY);
      const users = localStorage.getItem(USERS_KEY);

      if (workouts && users) {
        console.log("Mock database already seeded.");
        return;
      }

      console.log("Seeding mock database from athlete_recovery_dataset.csv...");
      const response = await fetch('/athlete_recovery_dataset.csv');
      if (!response.ok) {
        throw new Error("Failed to fetch athlete_recovery_dataset.csv");
      }
      const csvText = await response.text();
      const records = this.parseCSV(csvText);

      // Save workouts
      localStorage.setItem(WORKOUTS_KEY, JSON.stringify(records));

      // Auto-populate default users R01 - R45 based on CSV data
      const defaultUsers = {};
      const uniqueRunners = new Set();

      records.forEach(row => {
        const runnerId = row.Runner_ID;
        if (runnerId && !uniqueRunners.has(runnerId)) {
          uniqueRunners.add(runnerId);
          // Level is from the CSV, defaults are randomized for weight/age
          const numId = parseInt(runnerId.replace(/\D/g, '')) || 0;
          defaultUsers[runnerId] = {
            runnerId: runnerId,
            name: `Runner ${String(numId).padStart(2, '0')}`,
            password: runnerId, // Password is the same as Runner ID (e.g. R01 / R01)
            level: row.Runner_Level || "Beginner",
            age: 20 + (numId % 20), // deterministic but varied age
            weight: 60 + (numId % 25), // deterministic weight
          };
        }
      });

      localStorage.setItem(USERS_KEY, JSON.stringify(defaultUsers));
      console.log(`Successfully seeded ${records.length} workouts and ${Object.keys(defaultUsers).length} default runner accounts!`);
    } catch (error) {
      console.error("Error seeding mock database from CSV:", error);
    }
  },

  getUsers() {
    return JSON.parse(localStorage.getItem(USERS_KEY)) || {};
  },

  saveUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  },

  getWorkouts() {
    return JSON.parse(localStorage.getItem(WORKOUTS_KEY)) || [];
  },

  saveWorkouts(workouts) {
    localStorage.setItem(WORKOUTS_KEY, JSON.stringify(workouts));
  },

  login(runnerId, password) {
    const users = this.getUsers();
    const user = users[runnerId];
    if (user && user.password === password) {
      return { success: true, user: { ...user, password: undefined } };
    }
    return { success: false, error: "Invalid Runner ID or password." };
  },

  register(userData) {
    const users = this.getUsers();
    if (users[userData.runnerId]) {
      return { success: false, error: "Runner ID already registered." };
    }
    users[userData.runnerId] = userData;
    this.saveUsers(users);
    return { success: true, user: { ...userData, password: undefined } };
  },

  saveWorkoutEntry(runnerId, workout) {
    const workouts = this.getWorkouts();
    // Add runner level if missing
    const users = this.getUsers();
    const user = users[runnerId];
    const userLevel = user ? user.level : "Beginner";

    const newRecord = {
      Runner_ID: runnerId,
      Runner_Level: userLevel,
      Date: workout.Date || new Date().toISOString().split('T')[0],
      Workout_Type: workout.Workout_Type,
      Distance_km: workout.Distance_km || "",
      Actual_Pace_min_per_km: workout.Actual_Pace_min_per_km || "",
      Suggested_Pace_min_per_km: workout.Suggested_Pace_min_per_km || "",
      Workout_Completed: workout.Workout_Completed || "Yes",
      Fatigue_Score: String(workout.Fatigue_Score),
      Sleep_Hours: String(workout.Sleep_Hours),
      Perceived_Recovery_Score: String(workout.Perceived_Recovery_Score),
      Injury_Flag: workout.Injury_Flag,
      Injury_Type: workout.Injury_Type || "None",
      Runner_Notes: workout.Runner_Notes || ""
    };

    workouts.unshift(newRecord); // Add to beginning of history
    this.saveWorkouts(workouts);
    return { success: true, record: newRecord };
  },

  getRunnerHistory(runnerId) {
    const workouts = this.getWorkouts();
    // Return workouts sorted by date descending
    return workouts
      .filter(w => w.Runner_ID === runnerId)
      .sort((a, b) => parseSortDate(b.Date) - parseSortDate(a.Date));
  }
};

// --- FIREBASE DATABASE IMPLEMENTATION ---

// Helper to load Firebase dynamic import
async function getFirebaseSDK() {
  const authModule = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
  const firestoreModule = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
  const appModule = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js");
  return { appModule, authModule, firestoreModule };
}

// Convert Runner ID to a Firebase compliant email string
function runnerIdToEmail(runnerId) {
  return `${runnerId.toLowerCase().trim()}@recovery.com`;
}

// Initialize Firebase App
export async function initFirebase(config) {
  try {
    const { appModule, authModule, firestoreModule } = await getFirebaseSDK();
    const app = appModule.initializeApp(config);
    authInstance = authModule.getAuth(app);
    firestoreInstance = firestoreModule.getFirestore(app);
    isFirebaseMode = true;
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    console.log("Firebase initialized successfully!");
    return { success: true };
  } catch (error) {
    console.error("Firebase init failed, reverting to Mock mode:", error);
    isFirebaseMode = false;
    return { success: false, error: error.message };
  }
}

// Check saved config and auto-initialize Firebase if present
export async function tryAutoInitFirebase() {
  const savedConfig = localStorage.getItem(CONFIG_KEY);
  if (savedConfig) {
    const config = JSON.parse(savedConfig);
    return await initFirebase(config);
  }
  // No saved config, trigger CSV seeding for mock db
  await mockDb.seedFromCSV();
  return { success: false, mode: "mock" };
}

// Expose public API wrapper that routes requests dynamically based on mode
export const dbService = {
  getMode() {
    return isFirebaseMode ? "Firebase" : "Mock (Local)";
  },

  setMockMode() {
    isFirebaseMode = false;
    localStorage.removeItem(CONFIG_KEY);
    mockDb.seedFromCSV();
  },

  async login(runnerId, password) {
    if (!isFirebaseMode) {
      return mockDb.login(runnerId, password);
    }

    try {
      const { authModule, firestoreModule } = await getFirebaseSDK();
      const email = runnerIdToEmail(runnerId);
      const userCredential = await authModule.signInWithEmailAndPassword(authInstance, email, password);

      // Fetch user profile metadata from Firestore
      const userDocRef = firestoreModule.doc(firestoreInstance, "users", runnerId);
      const userDoc = await firestoreModule.getDoc(userDocRef);

      if (userDoc.exists()) {
        return { success: true, user: userDoc.data() };
      } else {
        // Fallback user profile in case doc missing
        return {
          success: true,
          user: { runnerId, name: `Runner ${runnerId}`, level: "Beginner", age: 30, weight: 70 }
        };
      }
    } catch (error) {
      console.error("Firebase login error:", error);
      return { success: false, error: error.message };
    }
  },

  async register(userData) {
    if (!isFirebaseMode) {
      return mockDb.register(userData);
    }

    try {
      const { authModule, firestoreModule } = await getFirebaseSDK();
      const email = runnerIdToEmail(userData.runnerId);

      // Create user in Auth
      await authModule.createUserWithEmailAndPassword(authInstance, email, userData.password);

      // Save metadata to Firestore document
      const userDocRef = firestoreModule.doc(firestoreInstance, "users", userData.runnerId);
      const profileData = { ...userData, password: undefined };
      await firestoreModule.setDoc(userDocRef, profileData);

      return { success: true, user: profileData };
    } catch (error) {
      console.error("Firebase registration error:", error);
      return { success: false, error: error.message };
    }
  },

  async saveWorkout(runnerId, workout) {
    if (!isFirebaseMode) {
      return mockDb.saveWorkoutEntry(runnerId, workout);
    }

    try {
      const { firestoreModule } = await getFirebaseSDK();

      // Fetch user level first
      const userDocRef = firestoreModule.doc(firestoreInstance, "users", runnerId);
      const userDoc = await firestoreModule.getDoc(userDocRef);
      const userLevel = userDoc.exists() ? userDoc.data().level : "Beginner";

      const dateStr = workout.Date || new Date().toISOString().split('T')[0];
      const newRecord = {
        Runner_ID: runnerId,
        Runner_Level: userLevel,
        Date: dateStr,
        Workout_Type: workout.Workout_Type,
        Distance_km: workout.Distance_km || "",
        Actual_Pace_min_per_km: workout.Actual_Pace_min_per_km || "",
        Suggested_Pace_min_per_km: workout.Suggested_Pace_min_per_km || "",
        Workout_Completed: workout.Workout_Completed || "Yes",
        Fatigue_Score: String(workout.Fatigue_Score),
        Sleep_Hours: String(workout.Sleep_Hours),
        Perceived_Recovery_Score: String(workout.Perceived_Recovery_Score),
        Injury_Flag: workout.Injury_Flag,
        Injury_Type: workout.Injury_Type || "None",
        Runner_Notes: workout.Runner_Notes || ""
      };

      // Store in subcollection or root collection
      const docId = `${runnerId}_${dateStr}_${Date.now()}`;
      const workoutDocRef = firestoreModule.doc(firestoreInstance, "workouts", docId);
      await firestoreModule.setDoc(workoutDocRef, newRecord);

      return { success: true, record: newRecord };
    } catch (error) {
      console.error("Firebase save workout error:", error);
      return { success: false, error: error.message };
    }
  },

  async getRunnerHistory(runnerId) {
    if (!isFirebaseMode) {
      return mockDb.getRunnerHistory(runnerId);
    }

    try {
      const { firestoreModule } = await getFirebaseSDK();
      const workoutsRef = firestoreModule.collection(firestoreInstance, "workouts");

      // Query workouts for specific runner
      const q = firestoreModule.query(
        workoutsRef,
        firestoreModule.where("Runner_ID", "==", runnerId)
      );

      const querySnapshot = await firestoreModule.getDocs(q);
      const results = [];
      querySnapshot.forEach(doc => {
        results.push(doc.data());
      });

      // Sort descending by Date
      return results.sort((a, b) => parseSortDate(b.Date) - parseSortDate(a.Date));
    } catch (error) {
      console.error("Firebase get history error:", error);
      return [];
    }
  },

  // Helper to fetch all unique runners and their levels for filtering
  async getAllRunners() {
    if (!isFirebaseMode) {
      const users = mockDb.getUsers();
      return Object.values(users).map(u => ({ id: u.runnerId, name: u.name, level: u.level }));
    }

    try {
      const { firestoreModule } = await getFirebaseSDK();
      const usersRef = firestoreModule.collection(firestoreInstance, "users");
      const querySnapshot = await firestoreModule.getDocs(usersRef);
      const results = [];
      querySnapshot.forEach(doc => {
        const data = doc.data();
        results.push({ id: data.runnerId, name: data.name, level: data.level });
      });
      return results;
    } catch (error) {
      console.error("Firebase get runners error:", error);
      return [];
    }
  }
};
