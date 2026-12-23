INSERT INTO accounts(id,account_type,system_code,currency)
VALUES (gen_random_uuid(),'SYSTEM','DRUB_ISSUANCE','DRUB');

INSERT INTO journal_transactions(id,actor_id,operation_type,entity_id,idempotency_key,request_hash)
SELECT gen_random_uuid(),owner_id,'DEMO_RUB_BONUS',owner_id,'demo-rub:' || owner_id,
       encode(sha256(convert_to('demo-rub:' || owner_id,'UTF8')),'hex')
FROM accounts WHERE account_type='USER' AND currency='DRUB';

INSERT INTO postings(id,transaction_id,account_id,currency,delta_minor)
SELECT gen_random_uuid(),j.id,a.id,'DRUB',1200
FROM journal_transactions j JOIN accounts a ON a.owner_id=j.actor_id AND a.currency='DRUB'
WHERE j.operation_type='DEMO_RUB_BONUS';

INSERT INTO postings(id,transaction_id,account_id,currency,delta_minor)
SELECT gen_random_uuid(),j.id,a.id,'DRUB',-1200
FROM journal_transactions j CROSS JOIN accounts a
WHERE j.operation_type='DEMO_RUB_BONUS' AND a.system_code='DRUB_ISSUANCE';

UPDATE accounts SET balance_minor=balance_minor+1200,version=version+1
WHERE account_type='USER' AND currency='DRUB';
UPDATE accounts SET balance_minor=balance_minor-(SELECT count(*)*1200 FROM accounts WHERE account_type='USER' AND currency='DRUB'),version=version+1
WHERE system_code='DRUB_ISSUANCE';
