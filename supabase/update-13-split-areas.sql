-- Update 13: split three life areas into six.
--   "ID & immigration" -> "ID" and "Immigration"
--   "Work & school"    -> "Work" and "School"
--   "Money & taxes"    -> "Money" and "Taxes"
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run twice.
-- It only changes the top folder name of documents you already have. New uploads use the new areas.

-- Immigration: the USCIS and asylum papers. Everything else that was in ID & immigration becomes ID.
update public.documents set folder_path[1] = 'Immigration'
  where folder_path[1] = 'ID & immigration'
    and folder_path[2] in ('Asylum application (I-589)', 'Employment authorization (I-765)', 'USCIS biometrics');
update public.documents set folder_path[1] = 'ID'
  where folder_path[1] = 'ID & immigration';

-- Work: the internship. Everything else that was in Work & school becomes School.
update public.documents set folder_path[1] = 'Work'
  where folder_path[1] = 'Work & school'
    and folder_path[2] in ('Morgan Stanley internship');
update public.documents set folder_path[1] = 'School'
  where folder_path[1] = 'Work & school';

-- Taxes: federal tax papers. Everything else that was in Money & taxes (loans, bills) becomes Money.
update public.documents set folder_path[1] = 'Taxes'
  where folder_path[1] = 'Money & taxes'
    and folder_path[2] in ('Federal taxes');
update public.documents set folder_path[1] = 'Money'
  where folder_path[1] = 'Money & taxes';
