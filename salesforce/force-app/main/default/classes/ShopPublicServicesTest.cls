@IsTest
private class ShopPublicServicesTest {
  @TestSetup
  static void setup() {
    TestDataFactory.createCatalog();
  }

  private static Integer post(String path, Object body) {
    RestContext.request = new RestRequest();
    RestContext.response = new RestResponse();
    RestContext.request.requestURI = '/shop/v1/' + path;
    RestContext.request.requestBody = Blob.valueOf(JSON.serialize(body));
    ShopApi.doPost();
    return RestContext.response.statusCode;
  }

  @IsTest
  static void chatStartsSendsAndIsLimited() {
    Wallet__c wallet = TestDataFactory.createWallet('chat@example.com', 0);
    String base = 'wallets/' + wallet.Id + '/chat/';
    Assert.areEqual(200, post(base + 'start', new Map<String, Object>()));
    String key = [SELECT Chat_Key__c FROM Wallet__c].Chat_Key__c;
    Assert.areEqual(32, key.length());
    ConciergeService.replyForTest = 'Hello';
    Map<String, Object> message = new Map<String, Object>{ 'chatKey' => key, 'text' => 'Hi' };
    Assert.areEqual(200, post(base + 'message', message));
    Assert.isTrue(RestContext.response.responseBody.toString().contains('Hello'));
    Assert.areEqual(1, [SELECT Chat_Count__c FROM Wallet__c].Chat_Count__c);

    message.put('chatKey', 'x'.repeat(32));
    Assert.areEqual(409, post(base + 'message', message), 'Another key is refused');
    message.put('chatKey', key);
    message.put('text', ' ');
    Assert.areEqual(400, post(base + 'message', message));
    update new Wallet__c(Id = wallet.Id, Chat_Count__c = ConciergeService.DAILY_LIMIT);
    message.put('text', 'Hi');
    Assert.areEqual(409, post(base + 'message', message), 'Daily limit');
  }

  @IsTest
  static void guestsChatWithoutAWallet() {
    ConciergeService.replyForTest = 'Piyush builds SFCC storefronts.';
    Map<String, Object> message = new Map<String, Object>{ 'text' => 'Who is Piyush?' };
    Assert.areEqual(200, post('chat/guest', message));
    String body = RestContext.response.responseBody.toString();
    Assert.isTrue(body.contains('Piyush builds SFCC storefronts.'));
    Assert.isTrue(body.contains('test-session'), 'A session to continue the chat');
    Assert.areEqual(0, [SELECT COUNT() FROM Wallet__c], 'No wallet is created or touched');

    message.put('text', ' ');
    Assert.areEqual(400, post('chat/guest', message));
    message.put('text', 'x'.repeat(ConciergeService.MAX_MESSAGE + 1));
    Assert.areEqual(400, post('chat/guest', message));
  }

  @IsTest
  static void attemptsAreLimitedPerWindow() {
    Map<String, Object> attempt = new Map<String, Object>{
      'key' => 'abc',
      'max' => 2,
      'windowMinutes' => 60
    };
    for (Integer i = 0; i < 2; i++) {
      Assert.areEqual(200, post('limit', attempt));
      Assert.isTrue(RestContext.response.responseBody.toString().contains('true'));
    }
    post('limit', attempt);
    Assert.isTrue(RestContext.response.responseBody.toString().contains('false'));

    Rate_Limit__c row = [SELECT Id FROM Rate_Limit__c];
    update new Rate_Limit__c(Id = row.Id, Resets_At__c = System.now().addMinutes(-1));
    post('limit', attempt);
    Assert.isTrue(RestContext.response.responseBody.toString().contains('true'), 'A new window');

    update new Rate_Limit__c(Id = row.Id, Resets_At__c = System.now().addMinutes(-1));
    attempt.put('key', 'other');
    post('limit', attempt);
    Assert.areEqual(1, [SELECT COUNT() FROM Rate_Limit__c], 'Expired rows are removed');
    attempt.put('max', 0);
    Assert.areEqual(400, post('limit', attempt));
  }

  @IsTest
  static void anAllowanceCanBeReadWithoutUsingIt() {
    RateLimitService.Request request = new RateLimitService.Request();
    request.key = 'chat';
    request.max = 3;
    request.windowMinutes = 60;
    request.peek = true;
    RateLimitService.Result fresh = RateLimitService.check(request);
    Assert.isTrue(fresh.allowed);
    Assert.areEqual(3, fresh.remaining);
    Assert.isNull(fresh.resetsAt, 'No window until the first attempt');

    request.peek = false;
    RateLimitService.Result first = RateLimitService.check(request);
    Assert.areEqual(2, first.remaining);
    Assert.isNotNull(first.resetsAt);

    request.peek = true;
    RateLimitService.Result peeked = RateLimitService.check(request);
    Assert.areEqual(2, peeked.remaining, 'Peeking counts nothing');
    Assert.areEqual(first.resetsAt, peeked.resetsAt);

    request.peek = false;
    RateLimitService.check(request);
    RateLimitService.check(request);
    RateLimitService.Result used = RateLimitService.check(request);
    Assert.isFalse(used.allowed);
    Assert.areEqual(0, used.remaining);
  }

  @IsTest
  static void chatHelpers() {
    Assert.areEqual('a', ConciergeService.textOf('{"type":"Text","value":"a"}'));
    Assert.areEqual('plain', ConciergeService.textOf('plain'));
    Assert.isNull(ConciergeService.walletFor(null));
    Assert.isNull(ConciergeService.walletFor('x'.repeat(32)));
    Wallet__c wallet = TestDataFactory.createWallet('gone@example.com', 0);
    Id walletId = wallet.Id;
    delete wallet;
    Assert.areEqual(404, post('wallets/' + walletId + '/chat/start', new Map<String, Object>()));
  }

  @IsTest
  static void emailGoesToOneAddressOrTheOwner() {
    Map<String, Object> email = new Map<String, Object>{
      'to' => 'a@example.com',
      'subject' => 'S',
      'html' => '<p>x</p>'
    };
    Assert.areEqual(200, post('email', email));
    email.put('to', 'a@example.com,b@example.com');
    Assert.areEqual(400, post('email', email));
    email.remove('to');
    Assert.areEqual(400, post('email', email));
    email.put('toOwner', true);
    Assert.areEqual(200, post('email', email));
    Assert.isTrue(ShopEmailService.lastSent);
  }

  @IsTest
  static void resumeIsStoredAsAFileOnTheOrder() {
    Wallet__c wallet = TestDataFactory.createWallet('resume@example.com', 400);
    Shop_Order__c shopOrder = TestDataFactory.createOrder(
      wallet.Id,
      'resume-review',
      OrderService.AWAITING_DETAILS
    );
    String path = 'wallets/' + wallet.Id + '/orders/' + shopOrder.Id + '/resume';
    Assert.areEqual(400, post(path, pdf('not a pdf file')));
    Assert.areEqual(400, post(path, new Map<String, Object>{ 'pdf' => null }));
    Assert.areEqual(200, post(path, pdf('%PDF-1.4 test')));
    Shop_Order__c saved = [SELECT Status__c, Resume_Url__c FROM Shop_Order__c];
    Assert.areEqual(OrderService.IN_PROGRESS, saved.Status__c);
    Assert.isTrue(saved.Resume_Url__c.contains('/ContentDocument/'));
    Assert.areEqual(
      1,
      [SELECT COUNT() FROM ContentVersion WHERE FirstPublishLocationId = :shopOrder.Id]
    );
    Assert.areEqual(409, post(path, pdf('%PDF-1.4 test')));
  }

  private static Map<String, Object> pdf(String text) {
    return new Map<String, Object>{ 'pdf' => EncodingUtil.base64Encode(Blob.valueOf(text)) };
  }
}
