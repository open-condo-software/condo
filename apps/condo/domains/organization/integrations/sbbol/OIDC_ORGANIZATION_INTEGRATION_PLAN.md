# План универсальной OIDC-интеграции с организациями

## Цели

Нужно получить универсальный механизм, в котором:

1. разные внешние пользователи могут иметь одинаковые телефоны и email;
2. одна организация Condo может иметь несколько договоров/учётных записей внешней системы;
3. каждый договор может иметь собственных пользователей, scopes, токены и банковские счета;
4. пользователь может явно подключить внешний договор к ранее созданной организации;
5. новая организация создаётся только по понятным и детерминированным правилам;
6. access/refresh tokens хранятся и обновляются для конкретной авторизации;
7. authorization code flow использует общую OIDC-инфраструктуру;
8. open-source код не содержит названий, claim-ов, endpoint-ов и бизнес-правил SBBOL;
9. провайдер-специфичные настройки хранятся в конфигурации внешнего OIDC-клиента или подключаемом приватном адаптере.

## Основной принцип

Нужно разделить четыре сущности, которые сейчас объединены одним callback:

```text
External user identity
    Кто авторизовался: issuer + sub

OIDC authorization grant
    Какая авторизация выдана, с какими scopes и token set

External organization connection
    Какой внешний договор/контур связан с какой организацией Condo

Organization
    Юридическое лицо внутри Condo
```

ИНН идентифицирует юридическое лицо, но не договор ДБО. Поэтому ИНН не может заменить внешний organization ID, а `HashOrgId` не может быть единственным полем самой организации Condo.

Для примера с ИНН `6324041706` целевая структура должна выглядеть так:

```text
Organization(inn=6324041706)
    ├── ExternalOrganizationConnection(HashOrgId=X)
    │       ├── Authorization(sub=A1, tokens=...)
    │       ├── Authorization(sub=A2, tokens=...)
    │       └── BankAccounts(...)
    └── ExternalOrganizationConnection(HashOrgId=Y)
            ├── Authorization(sub=B1, tokens=...)
            └── BankAccounts(...)
```

## Разделение login и connect flow

Должны существовать два явных пользовательских действия.

### Login flow

Назначение: войти в Condo через внешний OIDC Provider.

Результат:

- найдена или создана `UserExternalIdentity`;
- найдена или создана техническая запись `User`;
- создана пользовательская сессия;
- организация не должна незаметно перепривязываться только из-за login.

### Connect organization flow

Назначение: подключить внешний договор к конкретной существующей организации.

Результат:

- текущая Condo-сессия сохраняется;
- создаётся или обновляется external organization connection;
- сохраняется authorization grant и token set;
- подключаются разрешённые integration contexts;
- внешний пользователь не получает роль администратора автоматически.

Начало connect flow должно происходить из контекста выбранной организации. В серверной сессии сохраняются:

```text
flow = connect_organization
organizationId
initiatedByUserId
oidcClientId
state
nonce
returnUrl
requestedCapabilities
```

`organizationId`, capabilities и provider policy нельзя доверять query string после callback — они должны восстанавливаться из серверной сессии.

## Универсальная модель внешнего OIDC-клиента

### Не смешивать с текущим OidcClient без явного типа

Существующий `user.OidcClient` описывает relying party, для которого Condo является OIDC Provider. Внешняя авторизация имеет обратное направление: Condo сам является relying party.

Предпочтительный вариант — отдельная универсальная схема, например `ExternalOidcClient`. Альтернатива — добавить в существующий `OidcClient` обязательный `kind`, но это сложнее для миграции и повышает риск смешения настроек.

### Предлагаемые поля ExternalOidcClient

Публичная конфигурация:

```text
name
issuer
discoveryUrl или явные endpoints
clientId
redirectUri
scopes
responseType
tokenEndpointAuthMethod
isEnabled

userClaimsMapping:
    subject
    name
    phone
    phoneVerified
    email
    emailVerified

organizationClaimsMapping:
    externalOrganizationId
    tin
    name
    kpp
    ogrn
    address

policies:
    userMatchingPolicy
    organizationResolutionPolicy
    allowOrganizationCreation
    requireExplicitOrganizationConfirmation
    trustedUserClaims
    capabilities

transport:
    adapterType
    options
```

Секретные значения не следует хранить открытым JSON в GraphQL payload:

```text
clientSecretRef
clientCertificateRef
clientCertificatePassphraseRef
```

Это ссылки на secret storage. Open-source схема знает только интерфейс получения секрета, но не содержит SBBOL-сертификатов или credentials.

### Расширения протокола

Стандартный адаптер должен поддерживать OIDC discovery, JWKS и штатную проверку подписи.

Для нестандартного провайдера используется `adapterType`. Реализация SBBOL-адаптера с mTLS, GOST, особыми endpoint-ами и ротацией client secret должна находиться в приватном пакете/плагине. Open-source код вызывает только универсальный интерфейс:

```text
buildAuthorizationUrl
exchangeAuthorizationCode
fetchUserInfo
refreshToken
revokeToken
validateTokenSet
```

Нельзя сохранять текущее поведение, при котором ошибка проверки JWT игнорируется. Адаптер обязан либо достоверно проверить подпись, либо завершить авторизацию ошибкой.

## Целевая доменная модель

Названия ниже рабочие и могут быть скорректированы при реализации.

### ExternalOrganizationConnection

Описывает один внешний договор/tenant/account, связанный с организацией Condo.

```text
id
organization
oidcClient
externalOrganizationId
externalTin
status: pending | active | disabled | revoked | error
capabilities
meta
connectedBy
connectedAt
lastSuccessfulSyncAt
lastError
```

Ограничения:

- уникальный активный `(oidcClient, externalOrganizationId)`;
- у одной `Organization` может быть сколько угодно connections;
- один ИНН может встречаться у нескольких connections;
- connection не заменяет `Organization.importId` и не перезаписывает происхождение организации.

Признак «организация подключена к SBBOL» или другому провайдеру должен вычисляться по наличию активной connection с нужной capability, а не по `Organization.importRemoteSystem`.

### ExternalOidcAuthorization

Описывает конкретную пользовательскую авторизацию внутри внешней connection.

```text
id
connection
oidcClient
externalSubject = issuer + sub
user                  # nullable, если авторизация используется только интеграцией
authorizedBy          # Condo-пользователь, запустивший connect flow
scopes
status: active | expired | revoked | error
accessTokenRef
refreshTokenRef
accessTokenExpiresAt
refreshTokenExpiresAt
tokenType
meta
lastRefreshedAt
```

Для одного договора может существовать несколько authorization-записей разных внешних пользователей. Это позволяет использовать разные наборы доступных счетов и scopes.

### Связь банковского счёта с connection

Банковский account integration context должен содержать ссылку на `ExternalOrganizationConnection` или универсальный `externalConnectionId`.

Это необходимо, чтобы:

- понимать, из какого ДБО получен счёт;
- выбирать правильный refresh token для транзакций;
- синхронизировать все ДБО одной организации;
- безопасно отключать один договор, не затрагивая остальные;
- разрешать ситуацию, когда один и тот же счёт виден из нескольких authorization grants.

Если один счёт возвращается несколькими grants одного ДБО, сам `BankAccount` не дублируется. Источники доступа к нему хранятся отдельными context/link-записями.

## Логика пользователя без склейки по телефону

### Идентификатор

Автоматическое сопоставление выполняется только по стабильному внешнему ключу:

```text
oidcClient/provider + issuer + sub + userType
```

Если провайдер гарантирует другой стабильный subject claim, его выбор задаётся `userClaimsMapping.subject`. Телефон и email не являются идентификаторами.

### Новый внешний пользователь

Если identity не найдена:

- при login flow создаётся новый external-only `User`;
- `phone` и `email` не занимают локальные уникальные поля;
- контактные данные сохраняются в `externalPhone` и `externalEmail`;
- локальный вход по внешнему телефону невозможен;
- создаётся `UserExternalIdentity`.

Для этого понадобится изменить validation `User`, разрешив создание staff-пользователя без локального `phone`, если он создаётся доверенным external-auth сервисом и получает внешнюю identity. Желательно выполнять создание `User` и identity в одной транзакционной service-операции.

### Явная привязка identity к текущему пользователю

Если авторизованный Condo-пользователь выбирает «Привязать способ входа», новая identity может быть связана с ним явно. Телефон при этом не участвует в решении.

Если identity уже принадлежит другому Condo-пользователю, автоматический перенос запрещён. Нужен отдельный account merge/recovery flow с подтверждением обеих сторон или участием support.

В connect organization flow связывать внешнюю identity с текущим `User` необязательно: authorization может быть сохранена как доступ к организации, не меняя способ входа пользователя.

## Логика выбора, создания и связывания организации

### Приоритет 1: существующая connection

Сначала выполняется поиск по:

```text
oidcClient + externalOrganizationId
```

Если connection найдена:

- используется связанная `Organization`;
- новый authorization grant добавляется к той же connection;
- ИНН из claims сравнивается с сохранённым ИНН;
- несовпадение переводится в отдельный conflict flow, а не создаёт новую организацию.

### Приоритет 2: явно выбранная организация

В connect flow организация уже известна из серверной сессии.

Перед созданием connection проверяется:

1. пользователь всё ещё авторизован под тем же `initiatedByUserId`;
2. организация активна;
3. пользователь является активным сотрудником;
4. роль имеет право управления интеграциями/банковскими подключениями;
5. нормализованный ИНН организации совпадает с ИНН из OIDC claims;
6. организация не имеет конфликтующей connection для того же внешнего договора;
7. подключаемые billing/acquiring/banking capabilities не конфликтуют с активными интеграциями.

При успехе создаётся новая connection. Наличие другой connection с тем же ИНН не является конфликтом: это нормальный случай нескольких договоров ДБО.

### Приоритет 3: организация существующего Condo-пользователя

В login flow, если external identity уже связана с Condo-пользователем, можно найти активные организации, которыми он имеет право управлять и у которых совпадает ИНН.

Поведение:

- ровно один кандидат — предложить пользователю подтвердить подключение;
- несколько кандидатов — показать выбор и предупреждение о возможных дублях;
- кандидатов нет — предложить создать новую организацию;
- глобальная организация с тем же ИНН, в которой пользователь не состоит, не может быть подключена автоматически.

Подтверждение предпочтительнее текущей автоматической склейки: совпадение ИНН доказывает юридическое лицо, но не право изменять конкретную запись Condo.

### Создание новой организации

Новая организация создаётся только когда одновременно выполнены условия:

1. connection по внешнему organization ID не найдена;
2. пользователь не выбрал существующую организацию;
3. нет единственного подтверждённого кандидата среди управляемых пользователем организаций;
4. policy OIDC-клиента разрешает auto-create;
5. пользователь подтвердил создание, если policy требует confirmation.

Создание должно быть идемпотентным. Уникальное ограничение connection предотвращает появление двух организаций при параллельных callback одного `externalOrganizationId`.

### Организация с тем же ИНН без доступа пользователя

Она не присоединяется автоматически. Возможные действия:

- создать отдельную организацию и записать duplicate candidate для support;
- предложить запросить доступ к найденной организации;
- запустить отдельный merge flow.

Выбор задаётся `organizationResolutionPolicy`, но безопасное значение по умолчанию — не раскрывать и не изменять чужую организацию.

## Матрица конфликтов

| Ситуация | Решение |
| --- | --- |
| Connection с этим external organization ID уже связана с выбранной организацией | Идемпотентно добавить/обновить authorization |
| Connection связана с другой организацией | Остановить flow; отдельный transfer/merge процесс |
| У выбранной организации уже есть другой external organization ID с тем же ИНН | Разрешить: это второй договор ДБО |
| У выбранной организации connection того же client/provider, но policy допускает только одну | Показать конфликт policy; не перезаписывать |
| ИНН выбранной организации не совпадает с claim | Остановить flow |
| Несколько организаций пользователя имеют тот же ИНН | Попросить выбрать; не выбирать по `updatedAt` |
| Чужая организация имеет тот же ИНН | Не присоединять автоматически |
| `issuer + sub` уже связан с другим User | Не переносить identity автоматически; organization authorization можно хранить отдельно |
| Одинаковый телефон у нескольких subjects | Не является конфликтом |
| Один subject авторизует несколько external organization ID | Создать несколько authorization/connection links |
| Два callback выполняются одновременно | Транзакция, unique constraints, идемпотентный callback |
| Активна несовместимая банковская/acquiring/billing интеграция | Проверить до изменения данных и показать явный конфликт |

## Хранение и обновление токенов

### Ключ хранения

Token set должен принадлежать `ExternalOidcAuthorization`, а не паре `User + Organization`.

Минимальный ключ:

```text
oidcClientId + connectionId + authorizationId
```

Это позволяет одному пользователю хранить несколько token set-ов для одной организации и разным пользователям хранить token set-ы одного ДБО.

### Разделение metadata и secret values

В PostgreSQL хранятся:

- relation-ы;
- scopes;
- expiration timestamps;
- статусы;
- причины ошибок;
- ссылки на secrets;
- audit information.

В secret storage хранятся:

- access token;
- refresh token;
- при необходимости ID token.

Refresh token должен быть зашифрован или находиться во внешнем secret manager. Токены и client secrets запрещено писать в application logs.

### Refresh flow

Универсальный token service должен:

1. выбрать authorization, дающую доступ к нужной connection/account/capability;
2. проверить expiration;
3. захватить distributed lock на authorization;
4. выполнить refresh через adapter OIDC-клиента;
5. атомарно заменить token set, включая rotated refresh token;
6. обновить metadata;
7. при `invalid_grant` перевести authorization в `expired` и запросить повторное подключение;
8. при отключении вызвать revoke, если provider это поддерживает.

Если один grant перестал работать, синхронизация может попробовать другой активный grant той же connection, имеющий необходимые scopes.

## Универсальные extension points для организации

Общий OIDC callback не должен импортировать код конкретного банковского провайдера. После стандартной проверки token set и user info он вызывает универсальный organization service с нормализованными claims.

Предлагаемый контракт:

```text
normalizeUserClaims(rawClaims, clientConfig)
normalizeOrganizationClaims(rawClaims, clientConfig)
resolveOrganization(normalizedClaims, flowContext, policy)
connectExternalOrganization(organization, normalizedClaims, authorization)
applyCapabilities(connection, configuredCapabilities)
```

Provider-specific claim names задаются mapping-конфигурацией. Нестандартная криптография и transport реализуются adapter-ом. Бизнес-действия после подключения задаются capabilities или подписчиками на событие `ExternalOrganizationConnectionActivated`.

Банковский домен должен реагировать на capability, например `bank_accounts_read` или `bank_transactions_read`, а не на строку `sbbol` в `Organization.importRemoteSystem`.

## Что остаётся в open-source части

В open-source коде остаются:

- стандартный external OIDC client и Passport/router integration;
- универсальные схемы OIDC client, identity, authorization и organization connection;
- claim mapping;
- policies создания/выбора организации;
- безопасное token storage API;
- refresh/revoke orchestration;
- capability/event API;
- generic UI «Войти через провайдера» и «Подключить провайдера»;
- тестовые OIDC provider fixtures.

В open-source коде не остаются:

- `SBBOL_AUTH_CONFIG` и `SBBOL_AUTH_CONFIG_EXTENDED`;
- SBBOL endpoint paths;
- `HashOrgId`, `OrgName`, `orgKpp` и другие имена SBBOL claims;
- GOST и PFX-детали конкретного провайдера;
- SBBOL client secret rotation;
- SBBOL-константы и branding;
- правила конкретного банковского продукта.

В приватной конфигурации/плагине остаются:

- запись external OIDC client;
- claim mapping SBBOL;
- scopes и capabilities;
- secret references;
- transport adapter для mTLS/GOST;
- при необходимости provider-specific hooks.

## План реализации

### Этап 0. Зафиксировать протокольные гарантии

До изменения схемы нужно подтвердить у провайдера:

- является ли `sub` стабильным и в какой области уникальности;
- как соотносятся `sub`, `userGuid` и договор ДБО;
- является ли `HashOrgId` стабильным ID договора;
- может ли один `sub` иметь доступ к нескольким `HashOrgId`;
- какие scopes определяют доступные счета;
- поддерживаются ли discovery, JWKS, token revocation и refresh token rotation;
- как должна выполняться проверка GOST-подписи.

Результат этапа — короткий ADR с выбранными canonical identifiers.

### Этап 1. Закрыть критичные риски текущего flow

- прекратить логирование headers, bodies, client secrets и token values;
- не игнорировать ошибки проверки JWT;
- убрать возможность включать произвольные features из query string;
- устранить двойное уведомление;
- добавить явную обработку отсутствующего `OrganizationEmployee`;
- проверять только выбранную обычную или extended конфигурацию;
- добавить диагностику конфликтов `HashOrgId`, ИНН и identity.

Этот этап можно выполнить до архитектурной миграции.

### Этап 2. Добавить универсальные схемы

- `ExternalOidcClient`;
- `ExternalOrganizationConnection`;
- `ExternalOidcAuthorization`;
- relation от bank account integration context к connection;
- unique constraints и статусы;
- безопасные access rules и audit fields.

Секреты из GraphQL payload вынести в secret references.

### Этап 3. Унифицировать внешний OIDC flow

- расширить Passport integration режимами `login` и `connect_organization`;
- добавить стандартный OIDC adapter;
- добавить интерфейс нестандартного transport adapter;
- использовать общий `UserExternalIdentity` flow;
- добавить server-side flow state;
- сделать callback идемпотентным.

### Этап 4. Исправить модель внешних пользователей

- отказаться от поиска по телефону/email;
- использовать `issuer + sub`;
- сохранять телефон/email как external contacts;
- разрешить external-only staff user без локального телефона;
- добавить отдельный explicit identity-link flow;
- покрыть тестами одинаковые телефоны и identity conflicts.

### Этап 5. Реализовать organization resolution service

- connection lookup по external organization ID;
- connect к явно выбранной организации;
- поиск только среди управляемых пользователем организаций;
- UI подтверждения/выбора;
- policy-controlled organization creation;
- conflict и duplicate candidate records;
- транзакционные unique constraints.

### Этап 6. Перенести токены

- создать metadata для существующих Redis token set-ов;
- связать каждый token set с connection и authorization;
- изменить ключи secret storage;
- реализовать lock, refresh, rotation и revoke;
- исключить токены из логов;
- добавить reauthorization status и UI.

Для старых данных, где нельзя однозначно восстановить `HashOrgId`, connection создаётся по текущему `Organization.importId`. Неоднозначные пользовательские токены помечаются для повторной авторизации.

### Этап 7. Перевести банковскую синхронизацию

- обходить все активные connections организации, а не один `organization.id`;
- выбирать authorization по connection и scopes;
- сохранять источник каждого счёта;
- дедуплицировать один счёт, видимый через несколько grants;
- отключать один ДБО независимо от других;
- убрать фильтры по `Organization.importRemoteSystem=sbbol`.

### Этап 8. Вынести SBBOL-специфику

- создать приватную запись external OIDC client;
- перенести claim mapping, scopes и endpoints в конфигурацию;
- перенести mTLS/GOST/secret rotation в приватный adapter;
- заменить SBBOL routes общими external OIDC routes;
- удалить SBBOL-specific user/organization sync из open-source части;
- оставить временный compatibility redirect со старых URL.

### Этап 9. Миграция и выключение legacy flow

- backfill connection для организаций с `importRemoteSystem=sbbol`;
- сохранить `importId` на переходный период только для совместимости;
- сравнить результаты legacy и нового sync в shadow mode;
- перевести UI на новый connect flow;
- выключить cron-задачи, использующие user identities и `syncedOrgIds`;
- после стабилизации удалить legacy поля из SBBOL-логики.

## Минимальный набор тестов

### Пользователи

- два разных `sub` с одинаковым телефоном создают две identity и не объединяются;
- повторный вход того же `issuer + sub` возвращает того же пользователя;
- identity, принадлежащая другому пользователю, не переносится;
- external-only пользователь не может войти по внешнему телефону как по локальному.

### Организации и ДБО

- одна организация имеет две connections с разными external organization ID и одинаковым ИНН;
- один договор имеет несколько authorization grants;
- повторный callback идемпотентен;
- connection не может одновременно принадлежать двум организациям;
- одинаковый ИНН чужой организации не приводит к автоматической склейке;
- явный connect flow не меняет Condo-сессию и роли сотрудников;
- несовпадающий ИНН блокирует connect;
- параллельные callback не создают дубли.

### Токены и банковские данные

- tokens двух ДБО одного пользователя не перезаписывают друг друга;
- refresh token rotation атомарно сохраняет новый token set;
- синхронизация обходит оба ДБО;
- один недоступный grant не блокирует другой активный grant;
- отключение одного ДБО не удаляет счета и grants другого;
- token values не попадают в логи.

## Критерии готовности

Решение можно считать завершённым, когда:

1. организация с ИНН `6324041706` может иметь две активные connections с разными `HashOrgId`;
2. каждый ДБО хранит собственные grants, пользователей, scopes и token set-ы;
3. разные `sub` с одинаковым телефоном не объединяются;
4. пользователь может подключить ДБО к ранее созданной организации явной кнопкой;
5. login и connect flow не имеют неявных побочных эффектов друг друга;
6. новая организация создаётся только по описанной policy;
7. банковская синхронизация обрабатывает все connections;
8. open-source код не содержит SBBOL-названий и протокольных деталей;
9. подпись token set проверяется, а secrets не попадают в логи.

