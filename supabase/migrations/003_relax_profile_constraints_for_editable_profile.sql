-- Relax profile constraints to support profile-first onboarding replacement values

alter table public.profiles
  drop constraint if exists profiles_diabetes_type_check,
  drop constraint if exists profiles_monitoring_mode_check,
  drop constraint if exists profiles_diet_type_check,
  drop constraint if exists profiles_exercise_frequency_check,
  drop constraint if exists profiles_alert_preference_check;

alter table public.profiles
  add constraint profiles_diabetes_type_check
    check (diabetes_type in ('Type 1', 'Type 2', 'Prediabetes', 'Other', null)),
  add constraint profiles_monitoring_mode_check
    check (monitoring_mode in ('CGM', 'Manual', 'Glucometer', null)),
  add constraint profiles_diet_type_check
    check (diet_type in ('Regular', 'Low-carb', 'Keto', 'Other', 'Veg', 'Non-veg', 'Mixed', null)),
  add constraint profiles_exercise_frequency_check
    check (exercise_frequency in ('Daily', 'Few times a week', 'Rare', 'Rarely', null));
