import csv
import datetime
import random
import math

# Set random seed for reproducibility
random.seed(42)

# Date Setup
START_DATE = datetime.date(2026, 5, 1)
DAYS = 30
DATES = [START_DATE + datetime.timedelta(days=i) for i in range(DAYS)]

# Runner Level and Profiles Assignment
# 45 runners total:
# R01 - R15: Beginner
# R16 - R30: Intermediate
# R31 - R45: Advanced
RUNNERS = {}

for i in range(1, 46):
    runner_id = f"R{i:02d}"
    if i <= 15:
        level = "Beginner"
        if i in [1, 2]:
            profile = "overtraining"
        elif i == 3:
            profile = "ideal_structured"
        elif i in [4, 5]:
            profile = "returning_injury"
        elif i in [6, 7]:
            profile = "steady_improvement"
        elif i in [8, 9, 10]:
            profile = "beginner_inconsistent"
        elif i in [11, 12]:
            profile = "beginner_too_fast"
        else: # 13, 14, 15
            profile = "beginner_skip_and_long"
    elif i <= 30:
        level = "Intermediate"
        if i in [16, 17]:
            profile = "overtraining"
        elif i in [18, 19]:
            profile = "ideal_structured"
        elif i in [20, 21]:
            profile = "returning_injury"
        elif i in [22, 23]:
            profile = "steady_improvement"
        elif i in [24, 25, 26]:
            profile = "intermediate_mix"
        elif i in [27, 28]:
            profile = "intermediate_too_fast"
        else: # 29, 30
            profile = "intermediate_stacked_hard"
    else:
        level = "Advanced"
        if i == 31:
            profile = "overtraining"
        elif i in [32, 33]:
            profile = "ideal_structured"
        elif i == 34:
            profile = "returning_injury"
        elif i == 35:
            profile = "steady_improvement"
        elif i in [36, 37, 38, 39, 40]:
            profile = "advanced_structured"
        elif i in [41, 42]:
            profile = "advanced_occasional_overtrain"
        else: # 43, 44, 45
            profile = "advanced_miss_workouts"

    # Set initial states
    RUNNERS[runner_id] = {
        "id": runner_id,
        "level": level,
        "profile": profile,
        "fatigue": random.uniform(2.0, 3.5),
        "injury_flag": "No",
        "injury_type": "None",
        "injury_days_left": 0,
        "fitness_level": 1.0,  # multiplier for performance
        "consecutive_runs": 0,
        "last_workout_was_hard": False,
        "skip_count": 0,
    }

# Helper to format pace (from float to min/km MM:SS string)
def format_pace(pace_float):
    if pace_float is None or pace_float == 0:
        return ""
    minutes = int(pace_float)
    seconds = int(round((pace_float - minutes) * 60))
    if seconds == 60:
        minutes += 1
        seconds = 0
    return f"{minutes}:{seconds:02d}"

# Suggest pace based on runner level and workout type
def get_suggested_pace(level, workout_type):
    if level == "Beginner":
        base_easy = 8.0     # 8:00 min/km
        base_tempo = 7.0    # 7:00 min/km
        base_interval = 6.5 # 6:30 min/km
        base_long = 8.25    # 8:15 min/km
    elif level == "Intermediate":
        base_easy = 6.25    # 6:15 min/km
        base_tempo = 5.25   # 5:15 min/km
        base_interval = 4.75# 4:45 min/km
        base_long = 6.5     # 6:30 min/km
    else:  # Advanced
        base_easy = 5.0     # 5:00 min/km
        base_tempo = 4.25    # 4:15 min/km
        base_interval = 3.75# 3:45 min/km
        base_long = 5.25    # 5:15 min/km

    if workout_type == "Easy Run":
        return base_easy
    elif workout_type == "Tempo Run":
        return base_tempo
    elif workout_type == "Interval Run":
        return base_interval
    elif workout_type == "Long Run":
        return base_long
    return 0.0

# Generate notes based on runner state
def generate_notes(runner, workout_type, completed, pace_diff, sleep, fatigue, recovery):
    profile = runner["profile"]
    level = runner["level"]
    injury = runner["injury_type"]

    if injury != "None":
        injured_notes = [
            f"Resting due to {injury} pain. Focused on light stretching and ice.",
            f"Nursing my {injury}. Feels a bit stiff but slowly improving.",
            f"Complete rest. Waiting for {injury} to heal before running again.",
            f"Felt some pain in {injury} yesterday, keeping it completely rested today.",
            f"Active rehab for {injury}. Doing mobility work today."
        ]
        return random.choice(injured_notes)

    if workout_type == "Rest":
        if fatigue > 7.5:
            return random.choice([
                "Exhausted. Extremely glad today was a scheduled rest day.",
                "Legs feel like lead. Rest was desperately needed.",
                "Deep fatigue today. Slept in and did some foam rolling.",
                "Body is aching. Stretching and resting to recover."
            ])
        elif sleep < 6.0:
            return "Rest day, but slept poorly. Still feeling a bit tired."
        else:
            return random.choice([
                "Felt good to rest today. Focused on hydration and nutrition.",
                "Active recovery day. Legs feel refreshed and ready.",
                "Rest day. Feeling good and look forward to tomorrow's run.",
                "Good rest day. Spent time rolling out calves and hamstrings."
            ])

    if not completed:
        if fatigue > 8.0:
            return "Had to abandon workout. Legs felt completely empty and fatigued."
        elif injury != "None" or pace_diff < -0.5:
            return f"Stopped workout early. Felt sharp tightness in my muscles."
        else:
            return "Bailed on the run halfway. Just didn't have the energy today."

    # For completed runs
    notes_list = []
    if profile == "overtraining":
        notes_list = [
            "Pushed hard despite feeling tired. Determined to hit the numbers.",
            "Ran faster than suggested again. Legs feel tight but keeping the streak alive.",
            "Fatigued but forced myself through it. Heart rate was higher than normal.",
            "Ignored the suggested slow pace. Pushed hard to see what I could do."
        ]
    elif profile == "returning_injury":
        if runner["fitness_level"] < 0.95:
            notes_list = [
                "Kept it very slow to protect my joint/muscle. No pain during the run.",
                "First few km back. Super cautious pace, legs felt okay.",
                "Easing back into it. Focused on running smoothly without stressing the body.",
                "Run felt good, taking recovery very seriously."
            ]
        else:
            notes_list = [
                "Recovery is going well. Mileage starting to feel normal again.",
                "No pain at all. Pace is coming back naturally.",
                "Felt stable and strong. Glad to be back in consistent training."
            ]
    elif profile == "steady_improvement":
        notes_list = [
            "Felt amazing! Pace felt easier than last week.",
            "Strong, consistent pacing. Recovery between km felt quick.",
            "Progress feels great. Running at suggested pace felt very comfortable.",
            "Increasing mileage safely. Aerobic capacity is definitely improving."
        ]
    elif profile == "ideal_structured":
        notes_list = [
            "Hit the target pace perfectly. Controlled breathing and smooth stride.",
            "Perfect workout. Followed the structure exactly and finished feeling strong.",
            "Felt balanced. Slept well last night and it showed in the pacing.",
            "Great session. Felt fully recovered and executed the plan as written."
        ]
    elif profile in ["beginner_too_fast", "intermediate_too_fast"]:
        if pace_diff < -0.3:
            notes_list = [
                "Felt good and ran way faster than suggested. Heavy breathing at the end.",
                "Got carried away by enthusiasm and sprinted the last 2km. Spent now.",
                "Ran too fast. Need to learn to control my pacing on easy days.",
                "Pushed the pace too hard. Calves feel very tight now."
            ]
    elif profile == "beginner_skip_and_long":
        if workout_type == "Long Run":
            notes_list = [
                "Tried to go long after missing several runs. My legs are absolutely destroyed.",
                "Long run felt very heavy. Muscle soreness starting immediately after.",
                "Hard to finish. Walked the last kilometer due to cramping."
            ]

    # Fallback/General notes based on fatigue and recovery
    if not notes_list:
        if fatigue > 7.0:
            notes_list = [
                "Struggled today. Even the easy pace felt like a chore.",
                "Heavy legs from the start. Felt sluggish throughout the session.",
                "Barely finished. Energy levels are low. Need more sleep."
            ]
        elif recovery > 80:
            notes_list = [
                "Felt light on my feet. Great run today.",
                "Excellent session. Heart rate was low and energy was high.",
                "Strong finish. Feeling fit and well-recovered."
            ]
        else:
            notes_list = [
                "Standard run. Felt decent, keeping up consistency.",
                "Decent workout. Pace was steady and breathing controlled.",
                "Solid run. A little tight in the calves but overall good."
            ]

    return random.choice(notes_list)

# Generate the dataset
dataset = []

# Keep track of weekly stats for debugging/validation
weekly_mileage = {r_id: [0.0, 0.0, 0.0, 0.0, 0.0] for r_id in RUNNERS} # 5 weeks

for day_idx, date in enumerate(DATES):
    week_idx = day_idx // 7
    weekday = date.weekday() # 0 = Monday, 6 = Sunday

    for r_id, runner in RUNNERS.items():
        level = runner["level"]
        profile = runner["profile"]

        # 1. Handle Injury countdown
        if runner["injury_days_left"] > 0:
            runner["injury_days_left"] -= 1
            if runner["injury_days_left"] == 0:
                runner["injury_flag"] = "No"
                runner["injury_type"] = "None"
                # Reset fatigue to a lower recovery baseline after a long rest
                runner["fatigue"] = max(1.5, runner["fatigue"] - 4.5)

        is_injured = runner["injury_flag"] == "Yes"

        # 2. Determine Sleep Hours
        if profile == "overtraining" and runner["fatigue"] > 7.0:
            sleep_mean = 6.0
            sleep_sd = 0.8
        elif is_injured:
            sleep_mean = 7.8
            sleep_sd = 0.5
        elif profile == "ideal_structured":
            sleep_mean = 8.0
            sleep_sd = 0.4
        elif level == "Advanced":
            sleep_mean = 8.2
            sleep_sd = 0.5
        else:
            sleep_mean = 7.5
            sleep_sd = 0.7

        sleep = max(4.0, min(10.0, random.normalvariate(sleep_mean, sleep_sd)))
        sleep = round(sleep, 1)

        # 3. Determine Workout Type
        workout_type = "Rest"
        distance = 0.0
        suggested_pace = 0.0
        actual_pace = 0.0
        completed = "Yes"

        if is_injured:
            # Injured runners must rest
            workout_type = "Rest"
        else:
            # Workout scheduling based on profile and level
            if profile == "ideal_structured":
                if level == "Beginner":
                    # 3 runs per week: Tue (Easy), Thu (Easy), Sat (Long)
                    if weekday == 1: workout_type = "Easy Run"
                    elif weekday == 3: workout_type = "Easy Run"
                    elif weekday == 5: workout_type = "Long Run"
                elif level == "Intermediate":
                    # 4 runs per week: Tue (Easy), Wed (Tempo), Fri (Easy), Sat (Long)
                    if weekday == 1: workout_type = "Easy Run"
                    elif weekday == 2: workout_type = "Tempo Run"
                    elif weekday == 4: workout_type = "Easy Run"
                    elif weekday == 5: workout_type = "Long Run"
                else: # Advanced
                    # 5 runs per week: Tue (Interval), Wed (Easy), Thu (Tempo), Sat (Long), Sun (Easy)
                    if weekday == 1: workout_type = "Interval Run"
                    elif weekday == 2: workout_type = "Easy Run"
                    elif weekday == 3: workout_type = "Tempo Run"
                    elif weekday == 5: workout_type = "Long Run"
                    elif weekday == 6: workout_type = "Easy Run"

            elif profile == "overtraining":
                # Overtraining runners run way too much, almost every day, and stack hard sessions
                if level == "Beginner":
                    if weekday in [1, 2, 3, 4, 5]:
                        if weekday == 3: workout_type = "Tempo Run"
                        elif weekday == 5: workout_type = "Long Run"
                        else: workout_type = "Easy Run"
                elif level == "Intermediate":
                    if weekday in [1, 2, 3, 4, 5, 6]:
                        if weekday == 1: workout_type = "Tempo Run"
                        elif weekday == 2: workout_type = "Interval Run"
                        elif weekday == 4: workout_type = "Tempo Run"
                        elif weekday == 5: workout_type = "Long Run"
                        else: workout_type = "Easy Run"
                else: # Advanced
                    if weekday == 0: workout_type = "Tempo Run"
                    elif weekday == 1: workout_type = "Interval Run"
                    elif weekday == 2: workout_type = "Easy Run"
                    elif weekday == 3: workout_type = "Tempo Run"
                    elif weekday == 4: workout_type = "Interval Run"
                    elif weekday == 5: workout_type = "Long Run"
                    elif weekday == 6: workout_type = "Easy Run"

            elif profile == "returning_injury":
                # Starts injured (Days 1-5).
                if day_idx < 5:
                    workout_type = "Rest"
                    # Initialize injury at the start (Day 0)
                    if day_idx == 0:
                        runner["injury_flag"] = "Yes"
                        runner["injury_type"] = "Calf" if level == "Advanced" else ("Shin" if level == "Beginner" else "Knee")
                        runner["injury_days_left"] = 5 - day_idx
                        runner["fatigue"] = 7.5
                        is_injured = True
                else:
                    # After day 5, returns.
                    if level == "Beginner":
                        if weekday in [2, 5]: # Wed, Sat
                            workout_type = "Easy Run"
                    elif level == "Intermediate":
                        if weekday in [1, 3, 5]: # Tue, Thu, Sat
                            workout_type = "Easy Run"
                    else: # Advanced
                        if weekday in [1, 3, 5]:
                            workout_type = "Easy Run"
                        elif weekday == 6:
                            # Starts with easy run, then tempo after day 15
                            workout_type = "Tempo Run" if day_idx > 15 else "Easy Run"

            elif profile == "steady_improvement":
                # Start conservative, improve consistency & pace.
                # Weekly frequency/mileage increases systematically
                if level == "Beginner":
                    # Week 1: Tue (Easy), Sat (Easy) [2 runs]
                    # Week 2: Tue (Easy), Thu (Easy), Sat (Easy) [3 runs]
                    # Week 3: Tue (Easy), Thu (Easy), Sat (Long) [3 runs, longer]
                    # Week 4-5: Tue (Easy), Thu (Easy), Sat (Long) [3 runs, peak]
                    if week_idx == 0:
                        if weekday in [1, 5]: workout_type = "Easy Run"
                    elif week_idx == 1:
                        if weekday in [1, 3, 5]: workout_type = "Easy Run"
                    else:
                        if weekday in [1, 3]: workout_type = "Easy Run"
                        elif weekday == 5: workout_type = "Long Run"

                elif level == "Intermediate":
                    # Week 1: Tue (Easy), Fri (Easy), Sat (Long) [3 runs]
                    # Week 2: Tue (Easy), Wed (Tempo), Fri (Easy), Sat (Long) [4 runs]
                    # Week 3: Tue (Easy), Wed (Tempo), Fri (Easy), Sat (Long) [4 runs, longer]
                    # Week 4-5: Tue (Easy), Wed (Tempo), Fri (Easy), Sat (Long) [4 runs, peak]
                    if week_idx == 0:
                        if weekday in [1, 4]: workout_type = "Easy Run"
                        elif weekday == 5: workout_type = "Long Run"
                    else:
                        if weekday == 1: workout_type = "Easy Run"
                        elif weekday == 2: workout_type = "Tempo Run"
                        elif weekday == 4: workout_type = "Easy Run"
                        elif weekday == 5: workout_type = "Long Run"

                else: # Advanced
                    # Week 1: Tue (Interval), Wed (Easy), Fri (Easy), Sat (Long) [4 runs]
                    # Week 2: Tue (Interval), Wed (Easy), Thu (Tempo), Sat (Long), Sun (Easy) [5 runs]
                    # Week 3-5: Tue (Interval), Wed (Easy), Thu (Tempo), Sat (Long), Sun (Easy) [5 runs, longer]
                    if week_idx == 0:
                        if weekday == 1: workout_type = "Interval Run"
                        elif weekday in [2, 4]: workout_type = "Easy Run"
                        elif weekday == 5: workout_type = "Long Run"
                    else:
                        if weekday == 1: workout_type = "Interval Run"
                        elif weekday == 2: workout_type = "Easy Run"
                        elif weekday == 3: workout_type = "Tempo Run"
                        elif weekday == 5: workout_type = "Long Run"
                        elif weekday == 6: workout_type = "Easy Run"

            elif profile == "beginner_inconsistent":
                # Inconsistent: randomly decides to run, skips many days.
                if random.random() < 0.28: # Only ~28% chance to run
                    workout_type = "Easy Run"

            elif profile == "beginner_too_fast":
                if weekday in [1, 5]:
                    workout_type = "Easy Run"
                elif weekday == 3 and random.random() < 0.5:
                    workout_type = "Easy Run"

            elif profile == "beginner_skip_and_long":
                # Skips normal workouts, then tries to do a huge Long Run.
                if weekday == 5:
                    workout_type = "Long Run"

            elif profile == "intermediate_mix":
                if weekday in [1, 3, 5]:
                    workout_type = random.choice(["Easy Run", "Tempo Run"])
                elif weekday == 6 and random.random() < 0.4:
                    workout_type = "Easy Run"

            elif profile == "intermediate_too_fast":
                if weekday in [1, 4]: workout_type = "Easy Run"
                elif weekday == 2: workout_type = "Tempo Run"
                elif weekday == 5: workout_type = "Long Run"

            elif profile == "intermediate_stacked_hard":
                # Stacks hard sessions back to back
                if weekday == 1: workout_type = "Tempo Run"
                elif weekday == 2: workout_type = "Interval Run"
                elif weekday == 4: workout_type = "Tempo Run"
                elif weekday == 5: workout_type = "Long Run"

            elif profile == "advanced_structured":
                if weekday == 1: workout_type = "Interval Run"
                elif weekday == 2: workout_type = "Easy Run"
                elif weekday == 3: workout_type = "Tempo Run"
                elif weekday == 5: workout_type = "Long Run"
                elif weekday == 6: workout_type = "Easy Run"

            elif profile == "advanced_occasional_overtrain":
                if weekday in [1, 2, 3, 5, 6]:
                    if weekday == 1: workout_type = "Interval Run"
                    elif weekday == 2: workout_type = "Easy Run"
                    elif weekday == 3: workout_type = "Tempo Run"
                    elif weekday == 5: workout_type = "Long Run"
                    elif weekday == 6: workout_type = "Easy Run"
                elif weekday == 4: # Scheduled rest day
                    if random.random() < 0.4:
                        workout_type = "Easy Run"

            elif profile == "advanced_miss_workouts":
                if weekday == 1: workout_type = "Interval Run"
                elif weekday == 2: workout_type = "Easy Run"
                elif weekday == 3: workout_type = "Tempo Run"
                elif weekday == 5: workout_type = "Long Run"
                elif weekday == 6: workout_type = "Easy Run"

                if workout_type != "Rest" and runner["fatigue"] > 6.5:
                    workout_type = "Rest"
                    runner["skip_count"] += 1

        # 4. Set Distance and Pace for Runs
        if workout_type != "Rest":
            suggested_pace = get_suggested_pace(level, workout_type)

            # Assign Distance based on Level, Profile, and Workout Type
            if level == "Beginner":
                if workout_type == "Easy Run":
                    distance = random.uniform(3.5, 5.0)
                elif workout_type == "Tempo Run":
                    distance = random.uniform(3.5, 4.5)
                elif workout_type == "Interval Run":
                    distance = random.uniform(3.0, 4.0)
                elif workout_type == "Long Run":
                    if profile == "beginner_skip_and_long":
                        distance = random.uniform(10.0, 14.0)
                    else:
                        distance = random.uniform(6.0, 9.0)

            elif level == "Intermediate":
                if workout_type == "Easy Run":
                    distance = random.uniform(6.0, 9.0)
                elif workout_type == "Tempo Run":
                    distance = random.uniform(7.0, 10.0)
                elif workout_type == "Interval Run":
                    distance = random.uniform(6.0, 8.0)
                elif workout_type == "Long Run":
                    distance = random.uniform(12.0, 18.0)

            else: # Advanced
                if workout_type == "Easy Run":
                    distance = random.uniform(10.0, 14.0)
                elif workout_type == "Tempo Run":
                    distance = random.uniform(12.0, 16.0)
                elif workout_type == "Interval Run":
                    distance = random.uniform(10.0, 13.0)
                elif workout_type == "Long Run":
                    distance = random.uniform(22.0, 32.0)

            # Adjust distance if returning from injury (start very short)
            if profile == "returning_injury" and day_idx < 15:
                scale = 0.4 + (day_idx - 5) * 0.06 # ramps from 40% to 100%
                distance = distance * min(1.0, scale)

            # Adjust distance if steady improvement (systematic weekly ramp-up)
            if profile == "steady_improvement":
                # Scale: Week 1: 80%, Week 2: 90%, Week 3: 100%, Week 4: 110%
                scale = 0.8 + (week_idx * 0.1)
                distance = distance * scale

            # Round distance
            distance = round(distance, 1)

            # Determine Actual Pace
            pace_modifier = 0.0

            # If returning from injury, run slower
            if profile == "returning_injury" and day_idx < 18:
                pace_modifier += random.uniform(0.4, 0.8) # 24 to 48 secs slower per km
            # If overtraining or "too_fast", run faster than suggested
            elif profile in ["overtraining", "beginner_too_fast", "intermediate_too_fast"]:
                pace_modifier -= random.uniform(0.3, 0.6) # 18 to 36 secs faster
            # If steady improvement, pace gradually improves over the month
            elif profile == "steady_improvement":
                runner["fitness_level"] += 0.007
                improvement_factor = (day_idx / 30.0) * 0.35 # up to 21 seconds faster by end of month
                pace_modifier -= improvement_factor
            # Random variation
            pace_modifier += random.normalvariate(0.0, 0.1)

            actual_pace = suggested_pace + pace_modifier
            # Keep actual pace realistic (never faster than elite paces)
            min_allowable_pace = 3.2 if level == "Advanced" else (4.2 if level == "Intermediate" else 5.2)
            actual_pace = max(min_allowable_pace, actual_pace)
            actual_pace = round(actual_pace, 2)

            # Check if workout was completed
            if runner["fatigue"] > 9.0 and random.random() < 0.25:
                completed = "No"
                distance = round(distance * random.uniform(0.3, 0.6), 1)
                actual_pace = round(actual_pace + random.uniform(0.5, 1.2), 2)
            else:
                completed = "Yes"

            # Add to weekly mileage tracking
            weekly_mileage[r_id][week_idx] += distance

        # 5. Update Fatigue Score
        # Rule 1: Consecutive hard sessions increase Fatigue
        # Rule 2: Rest days reduce Fatigue
        # Rule 5: Easy runs have lower fatigue impact
        # Rule 6: Long runs and Interval sessions create larger fatigue increases
        # Rule 7: If Actual_Pace is significantly faster than Suggested_Pace, fatigue increases
        old_fatigue = runner["fatigue"]
        fatigue_change = 0.0

        if workout_type == "Rest":
            # Rest reduces fatigue. Recovery rate increases when fatigue is higher.
            base_recovery = -1.2 - (runner["fatigue"] * 0.20)
            sleep_factor = (sleep - 7.5) * 0.25
            fatigue_change = base_recovery - sleep_factor
            runner["consecutive_runs"] = 0
            runner["last_workout_was_hard"] = False
        else:
            # Workout increases fatigue
            # Base fatigue addition is based on level (more fit runners handle training better)
            level_factor = 1.0 if level == "Beginner" else (0.75 if level == "Intermediate" else 0.55)

            if workout_type == "Easy Run":
                base_fatigue_add = 1.0 * level_factor
                is_hard = False
            elif workout_type == "Tempo Run":
                base_fatigue_add = 2.4 * level_factor
                is_hard = True
            elif workout_type == "Interval Run":
                base_fatigue_add = 3.0 * level_factor
                is_hard = True
            else: # Long Run
                base_fatigue_add = 3.5 * level_factor
                is_hard = True

            # Adjust fatigue based on actual pace
            pace_diff = actual_pace - suggested_pace
            if pace_diff < -0.3:  # Running significantly faster
                base_fatigue_add += 1.5
            elif pace_diff > 0.4: # Running significantly slower
                if profile == "returning_injury":
                    base_fatigue_add *= 0.6 # light recovery jogging causes less fatigue
                else:
                    base_fatigue_add += 0.5

            # Consecutive runs penalty
            runner["consecutive_runs"] += 1
            if runner["consecutive_runs"] >= 2:
                base_fatigue_add += (runner["consecutive_runs"] - 1) * 0.5

            # Consecutive hard sessions penalty
            if is_hard and runner["last_workout_was_hard"]:
                base_fatigue_add += 1.5

            # Poor sleep penalty
            if sleep < 6.5:
                base_fatigue_add += 0.8

            fatigue_change = base_fatigue_add
            runner["last_workout_was_hard"] = is_hard

        runner["fatigue"] = max(1.0, min(10.0, runner["fatigue"] + fatigue_change))
        runner["fatigue"] = round(runner["fatigue"], 1)

        # 6. Injury Risk & Triggering Logic
        # Rule 4: Overtraining patterns produce high fatigue, lower recovery, higher injury probability
        injury_chance = 0.005 # base daily chance for general profiles

        # High fatigue increases risk
        if runner["fatigue"] > 8.0:
            injury_chance += 0.08
        if runner["fatigue"] > 9.0:
            injury_chance += 0.15

        # Overtraining profile has higher base risk
        if profile == "overtraining":
            injury_chance += 0.06

        # Beginner skipping and trying a long run risk
        if profile == "beginner_skip_and_long" and workout_type == "Long Run":
            injury_chance += 0.25 # 25% chance of injury on that sudden long run!

        # Stacked hard sessions
        if profile == "intermediate_stacked_hard" and runner["consecutive_runs"] >= 3:
            injury_chance += 0.08

        # SAFETY CONSTRAINT: Ideal structured, steady improvement, and recovering runners (day 6+) NEVER get new injuries.
        if profile in ["ideal_structured", "steady_improvement"] or (profile == "returning_injury" and day_idx >= 5):
            injury_chance = 0.0

        # Trigger Injury
        if not is_injured and workout_type != "Rest" and random.random() < injury_chance:
            runner["injury_flag"] = "Yes"
            if profile == "beginner_skip_and_long":
                runner["injury_type"] = "Shin"
            else:
                runner["injury_type"] = random.choice(["Calf", "Knee", "Hamstring", "Shin", "Ankle"])

            runner["injury_days_left"] = random.randint(4, 9)
            runner["fatigue"] = min(10.0, runner["fatigue"] + 1.0)
            is_injured = True
            completed = "No" # Got injured during the run

        # 7. Calculate Perceived Recovery Score (1-100)
        # Rule 3: Poor sleep should reduce Recovery Score
        # Rule 8: Recovery scores should remain realistic and not random
        base_rec_score = 100.0 - (runner["fatigue"] * 8.5)

        # Modulate by sleep hours
        sleep_impact = (sleep - 7.5) * 4.5

        # Modulate by injury
        injury_impact = 0.0
        if is_injured:
            injury_impact = -35.0
        elif runner["injury_days_left"] > 0:
            # recovering but not fully back
            injury_impact = -15.0

        rec_score = base_rec_score + sleep_impact + injury_impact + random.normalvariate(0.0, 3.0)
        rec_score = max(1, min(100, int(round(rec_score))))

        # 8. Generate Notes
        pace_diff = (actual_pace - suggested_pace) if workout_type != "Rest" else 0.0
        notes = generate_notes(runner, workout_type, completed == "Yes", pace_diff, sleep, runner["fatigue"], rec_score)

        # 9. Append to dataset
        dataset.append({
            "Runner_ID": r_id,
            "Runner_Level": level,
            "Date": date.strftime("%Y-%m-%d"),
            "Workout_Type": workout_type,
            "Distance_km": distance if workout_type != "Rest" else "",
            "Actual_Pace_min_per_km": format_pace(actual_pace) if workout_type != "Rest" else "",
            "Suggested_Pace_min_per_km": format_pace(suggested_pace) if workout_type != "Rest" else "",
            "Workout_Completed": completed if workout_type != "Rest" else "",
            "Fatigue_Score": runner["fatigue"],
            "Sleep_Hours": sleep,
            "Perceived_Recovery_Score": rec_score,
            "Injury_Flag": runner["injury_flag"],
            "Injury_Type": runner["injury_type"],
            "Runner_Notes": notes
        })

# Write to CSV
CSV_FILE_PATH = "athlete_recovery_dataset.csv"
fieldnames = [
    "Runner_ID", "Runner_Level", "Date", "Workout_Type", "Distance_km",
    "Actual_Pace_min_per_km", "Suggested_Pace_min_per_km", "Workout_Completed",
    "Fatigue_Score", "Sleep_Hours", "Perceived_Recovery_Score",
    "Injury_Flag", "Injury_Type", "Runner_Notes"
]

with open(CSV_FILE_PATH, mode="w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=fieldnames)
    writer.writeheader()
    writer.writerows(dataset)

print(f"Dataset successfully generated with {len(dataset)} rows and saved to {CSV_FILE_PATH}")

# Verify constraints & print summary statistics
print("\n--- Summary Statistics & Validation ---")
total_rows = len(dataset)
rest_count = sum(1 for r in dataset if r["Workout_Type"] == "Rest")
run_count = total_rows - rest_count
injury_count = sum(1 for r in dataset if r["Injury_Flag"] == "Yes")
unique_injured_runners = len(set(r["Runner_ID"] for r in dataset if r["Injury_Flag"] == "Yes"))

print(f"Total Records: {total_rows}")
print(f"Rest Days: {rest_count} ({rest_count/total_rows*100:.1f}%)")
print(f"Workout Days: {run_count} ({run_count/total_rows*100:.1f}%)")
print(f"Total Active Injuries Logged: {injury_count} record-days")
print(f"Unique Runners Injured: {unique_injured_runners} out of 45")

# Average sleep & recovery
avg_sleep = sum(r["Sleep_Hours"] for r in dataset) / total_rows
avg_recovery = sum(r["Perceived_Recovery_Score"] for r in dataset) / total_rows
avg_fatigue = sum(r["Fatigue_Score"] for r in dataset) / total_rows
print(f"Average Sleep: {avg_sleep:.2f} hours")
print(f"Average Fatigue Score: {avg_fatigue:.2f} / 10")
print(f"Average Perceived Recovery Score: {avg_recovery:.2f} / 100")

# Check weekly mileage averages for each level
# Weekly mileage is a dictionary mapping runner_id -> list of 5 week totals
level_mileages = {"Beginner": [], "Intermediate": [], "Advanced": []}
for r_id, weeks in weekly_mileage.items():
    lvl = RUNNERS[r_id]["level"]
    # We ignore Week 4 because it contains only 2 days of simulation, let's look at full weeks 0, 1, 2, 3
    for w in range(4):
        level_mileages[lvl].append(weeks[w])

print("\n--- Weekly Mileage Ranges by Level (Weeks 1-4) ---")
for lvl, mileages in level_mileages.items():
    min_mil = min(mileages)
    max_mil = max(mileages)
    avg_mil = sum(mileages) / len(mileages)
    print(f"{lvl} runners: Min = {min_mil:.1f} km, Max = {max_mil:.1f} km, Avg = {avg_mil:.1f} km")

print("\n--- Verification of Special Cases ---")
# Overtraining Case
overtraining_ids = ["R01", "R02", "R16", "R17", "R31"]
print("Overtraining Runners (Expected high fatigue, low recovery, multiple injuries):")
for oid in overtraining_ids:
    r_data = [r for r in dataset if r["Runner_ID"] == oid]
    high_fatigue_days = sum(1 for r in r_data if r["Fatigue_Score"] >= 7.5)
    low_rec_days = sum(1 for r in r_data if r["Perceived_Recovery_Score"] <= 45)
    injuries = set(r["Injury_Type"] for r in r_data if r["Injury_Type"] != "None")
    print(f"Overtraining Runner {oid} ({RUNNERS[oid]['level']}): High Fatigue Days = {high_fatigue_days}, Low Recovery Days = {low_rec_days}, Injuries = {list(injuries)}")

# Structured Case
structured_ids = ["R03", "R18", "R19", "R32", "R33"]
print("\nStructured Runners (Expected 0 injuries, low fatigue, high recovery):")
for sid in structured_ids:
    r_data = [r for r in dataset if r["Runner_ID"] == sid]
    max_fatigue = max(r["Fatigue_Score"] for r in r_data)
    min_rec = min(r["Perceived_Recovery_Score"] for r in r_data)
    injuries = set(r["Injury_Type"] for r in r_data if r["Injury_Type"] != "None")
    print(f"Structured Runner {sid} ({RUNNERS[sid]['level']}): Max Fatigue = {max_fatigue}, Min Recovery = {min_rec}, Injuries = {list(injuries)}")

# Returning from Injury Case
returning_ids = ["R04", "R05", "R20", "R21", "R34"]
print("\nReturning from Injury Runners (Expected active injury at start, recovery by end):")
for rid in returning_ids:
    r_data = [r for r in dataset if r["Runner_ID"] == rid]
    start_inj = r_data[0]["Injury_Flag"]
    start_inj_type = r_data[0]["Injury_Type"]
    end_fatigue = r_data[-1]["Fatigue_Score"]
    end_rec = r_data[-1]["Perceived_Recovery_Score"]
    print(f"Returning Runner {rid} ({RUNNERS[rid]['level']}): Day 1 Injured = {start_inj} ({start_inj_type}), Day 30 Fatigue = {end_fatigue}, Day 30 Recovery = {end_rec}")

# Improving Steadily Case
improving_ids = ["R06", "R07", "R22", "R23", "R35"]
print("\nImproving Steadily Runners (Expected increasing mileage, stable fatigue, no injury):")
for iid in improving_ids:
    weeks = weekly_mileage[iid]
    injuries = set(r["Injury_Type"] for r in dataset if r["Runner_ID"] == iid and r["Injury_Type"] != "None")
    print(f"Improving Runner {iid} ({RUNNERS[iid]['level']}): Weekly Mil = {[round(w, 1) for w in weeks[:4]]}, Injuries = {list(injuries)}")
