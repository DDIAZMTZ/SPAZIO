-- Spazio Beauty & Nails · 4/4 Datos iniciales
-- Precios en 0 = se muestran como "Valor en el salón". Ajusta precios, duraciones y horario
-- desde Table Editor de Supabase (o con UPDATE) antes de abrir las reservas.

insert into salons (slug, name, timezone, cancel_hours)
values ('spazio', 'Spazio Beauty & Nails', 'America/Bogota', 4);

with s as (select id from salons where slug = 'spazio')
insert into specialties (salon_id, slug, name, sort_order)
select s.id, v.slug, v.name, v.ord
from s, (values
  ('cabello', 'Cabello y rehabilitación capilar', 1),
  ('unas', 'Uñas', 2),
  ('belleza', 'Belleza y bienestar', 3)
) as v (slug, name, ord);

with s as (select id from salons where slug = 'spazio')
insert into services (salon_id, specialty_id, name, description, duration_min, price_cop, sort_order)
select s.id, sp.id, v.name, v.descr, v.dur, 0, v.ord
from s
join (values
  ('cabello', 'Diagnóstico capilar', 'Evaluamos tu cuero cabelludo y tu cabello para definir el tratamiento ideal.', 30, 1),
  ('cabello', 'Rehabilitación capilar', 'Tratamiento intensivo para cabello maltratado, quebradizo o con caída.', 90, 2),
  ('cabello', 'Hidratación profunda', 'Nutrición y sellado de la fibra capilar para un cabello suave y con brillo.', 60, 3),
  ('cabello', 'Corte y cepillado', 'Corte a tu medida y peinado con acabado profesional.', 60, 4),
  ('unas', 'Manicure tradicional', 'Limpieza, forma, cutícula y esmaltado.', 45, 1),
  ('unas', 'Pedicure tradicional', 'Cuidado completo de pies con exfoliación y esmaltado.', 60, 2),
  ('unas', 'Esmaltado semipermanente', 'Color de larga duración con brillo intacto por semanas.', 60, 3),
  ('unas', 'Uñas acrílicas', 'Extensión y diseño a tu gusto.', 120, 4),
  ('belleza', 'Limpieza facial profunda', 'Limpieza, exfoliación, extracción y mascarilla según tu tipo de piel.', 60, 1),
  ('belleza', 'Diseño de cejas', 'Perfilado que armoniza con tu rostro.', 30, 2)
) as v (cat, name, descr, dur, ord) on true
join specialties sp on sp.salon_id = s.id and sp.slug = v.cat;

-- Lunes (1) a sábado (6), 8:00 a 19:00. Domingo cerrado. CONFIRMAR con el salón.
with s as (select id from salons where slug = 'spazio')
insert into salon_hours (salon_id, weekday, opens, closes)
select s.id, d, '08:00', '19:00' from s, generate_series(1, 6) as d;
