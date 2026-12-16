INSERT INTO guess_questions (id, image_object_key, answer_normalized, hint, rules_version)
VALUES
('00000000-0000-4000-8000-000000000101', 'shape-01.svg', 'кошка', 'Домашнее животное', 'guess-v1'),
('00000000-0000-4000-8000-000000000102', 'shape-02.svg', 'рыба', 'Живёт в воде', 'guess-v1'),
('00000000-0000-4000-8000-000000000103', 'shape-03.svg', 'птица', 'Умеет летать', 'guess-v1')
ON CONFLICT (id) DO NOTHING;
