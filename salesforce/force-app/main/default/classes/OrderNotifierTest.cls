@IsTest
private class OrderNotifierTest {
  private class Mock implements HttpCalloutMock {
    private Integer status;
    private Mock(Integer status) {
      this.status = status;
    }
    public HttpResponse respond(HttpRequest request) {
      HttpResponse response = new HttpResponse();
      response.setStatusCode(status);
      return response;
    }
  }

  @TestSetup
  static void setup() {
    TestDataFactory.createCatalog();
  }

  private static Shop_Order__c inProgress() {
    Wallet__c wallet = TestDataFactory.createWallet('notify@example.com', 100);
    return TestDataFactory.createOrder(wallet.Id, 'ask-sfcc-question', 'In Progress');
  }

  @IsTest
  static void deliveryPingsTheStorefront() {
    Test.setMock(HttpCalloutMock.class, new Mock(200));
    Shop_Order__c shopOrder = inProgress();
    Test.startTest();
    shopOrder.Status__c = 'Delivered';
    update shopOrder;
    Test.stopTest();
    Assert.areEqual(0, [SELECT COUNT() FROM Task]);
  }

  @IsTest
  static void aFailedPingIsRetried() {
    Test.setMock(HttpCalloutMock.class, new Mock(503));
    Shop_Order__c shopOrder = inProgress();
    Test.startTest();
    shopOrder.Status__c = 'Cancelled';
    update shopOrder;
    Test.stopTest();
    Assert.areEqual(1, OrderNotifier.nextJobInTest.get(shopOrder.Id), 'Queued for a second try');
    Assert.areEqual(0, [SELECT COUNT() FROM Task]);
  }

  @IsTest
  static void theLastFailedTryLeavesATask() {
    Test.setMock(HttpCalloutMock.class, new Mock(503));
    Shop_Order__c shopOrder = inProgress();
    Test.startTest();
    System.enqueueJob(new OrderNotifier(new Map<Id, Integer>{ shopOrder.Id => 2 }));
    Test.stopTest();
    Assert.isNull(OrderNotifier.nextJobInTest);
    Assert.areEqual(1, [SELECT COUNT() FROM Task WHERE Subject LIKE 'Email the visitor%']);
  }

  @IsTest
  static void manyOrdersShareOneJobAndTheRestFollow() {
    Test.setMock(HttpCalloutMock.class, new Mock(200));
    String prefix = Shop_Order__c.SObjectType.getDescribe(SObjectDescribeOptions.DEFERRED)
      .getKeyPrefix();
    List<Id> orderIds = new List<Id>();
    for (Integer i = 0; i < 60; i++) {
      orderIds.add(Id.valueOf(prefix + String.valueOf(i).leftPad(12, '0')));
    }
    Test.startTest();
    OrderNotifier.notify(orderIds);
    Assert.areEqual(1, Limits.getQueueableJobs(), 'One job for 60 orders, not one each');
    Test.stopTest();
    Assert.areEqual(35, OrderNotifier.nextJobInTest.size(), '25 pinged, the rest queued next');
    Assert.areEqual(0, OrderNotifier.nextJobInTest.values()[0], 'Not yet tried');
  }

  @IsTest
  static void aNoticeIsClaimedOnceAndCanBeReleased() {
    Test.setMock(HttpCalloutMock.class, new Mock(200));
    Shop_Order__c shopOrder = inProgress();
    Assert.isFalse(OrderNotifier.claim(shopOrder.Id).due, 'Not delivered yet');
    shopOrder.Status__c = 'Delivered';
    update shopOrder;
    OrderNotifier.Claim first = OrderNotifier.claim(shopOrder.Id);
    Assert.isTrue(first.due);
    Assert.areEqual('notify@example.com', first.email);
    Assert.isFalse(OrderNotifier.claim(shopOrder.Id).due);
    OrderNotifier.release(shopOrder.Id);
    Assert.isTrue(OrderNotifier.claim(shopOrder.Id).due);
  }
}
