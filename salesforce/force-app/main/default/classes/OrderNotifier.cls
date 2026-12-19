/**
 * Called by the Order Delivered and Order Cancelled Flows. Pings the storefront with the order's ID
 * after the transaction commits; the storefront claims the notice and emails the visitor. The ping
 * carries no secret: the claim only succeeds for an order whose email is due, and only once.
 */
@SuppressWarnings(
  'PMD.QueueableWithoutFinalizer'
) // Each failure is caught per order, retried, then left as a Task.
public without sharing class OrderNotifier implements Queueable, Database.AllowsCallouts {
  private static final Integer MAX_ATTEMPTS = 3;
  /** Pings per job. The rest go to the next job, so a bulk status change stays within limits. */
  private static final Integer ORDERS_PER_JOB = 25;

  /** Order ID to the number of pings already tried for it. */
  private final Map<Id, Integer> triesByOrder;

  /** Tests can't chain jobs, so in a test the next job's orders are kept here instead. */
  @TestVisible
  private static Map<Id, Integer> nextJobInTest;

  @TestVisible
  private OrderNotifier(Map<Id, Integer> triesByOrder) {
    this.triesByOrder = triesByOrder;
  }

  /** Queues one job for all the orders, however many the Flow passes in. */
  @InvocableMethod(
    label='Notify visitor about order'
    description='Emails the visitor about a delivered or cancelled order.'
  )
  public static void notify(List<Id> orderIds) {
    Map<Id, Integer> triesByOrder = new Map<Id, Integer>();
    for (Id orderId : orderIds) {
      triesByOrder.put(orderId, 0);
    }
    if (!triesByOrder.isEmpty()) {
      System.enqueueJob(new OrderNotifier(triesByOrder));
    }
  }

  public void execute(QueueableContext context) {
    Map<Id, Integer> nextJob = new Map<Id, Integer>();
    Map<Id, String> gaveUp = new Map<Id, String>();
    Boolean retrying = false;
    Integer pinged = 0;
    for (Id orderId : triesByOrder.keySet()) {
      Integer tries = triesByOrder.get(orderId);
      if (pinged == ORDERS_PER_JOB) {
        nextJob.put(orderId, tries);
        continue;
      }
      pinged++;
      String problem = ping(orderId);
      if (problem == null) {
        continue;
      }
      if (tries + 1 < MAX_ATTEMPTS) {
        nextJob.put(orderId, tries + 1);
        retrying = true;
      } else {
        gaveUp.put(orderId, problem);
      }
    }
    leaveTasks(gaveUp);
    if (nextJob.isEmpty()) {
      return;
    }
    if (Test.isRunningTest()) {
      nextJobInTest = nextJob;
    } else {
      System.enqueueJob(new OrderNotifier(nextJob), retrying ? 1 : 0);
    }
  }

  /** Tells the storefront the order changed. Returns null on success, else what went wrong. */
  private static String ping(Id orderId) {
    try {
      HttpRequest request = new HttpRequest();
      request.setEndpoint(System.Label.Shop_Storefront_Url + '/api/webhooks/order-status');
      request.setMethod('POST');
      request.setHeader('Content-Type', 'application/json');
      request.setTimeout(10000);
      request.setBody(JSON.serialize(new Map<String, Object>{ 'orderId' => orderId }));
      HttpResponse response = new Http().send(request);
      return response.getStatusCode() == 200 ? null : 'HTTP ' + response.getStatusCode();
    } catch (Exception e) {
      return e.getMessage();
    }
  }

  /** Asks the offering's owner to email each visitor by hand. */
  private static void leaveTasks(Map<Id, String> problemsByOrder) {
    if (problemsByOrder.isEmpty()) {
      return;
    }
    List<Task> tasks = new List<Task>();
    for (Shop_Order__c shopOrder : [
      SELECT Id, Name, Service__r.OwnerId
      FROM Shop_Order__c
      WHERE Id IN :problemsByOrder.keySet()
      WITH SYSTEM_MODE
    ]) {
      tasks.add(
        new Task(
          OwnerId = shopOrder.Service__r.OwnerId,
          Priority = 'High',
          ActivityDate = Date.today(),
          Subject = 'Email the visitor of ' + shopOrder.Name + ' yourself',
          Description = problemsByOrder.get(shopOrder.Id)
        )
      );
    }
    insert as system tasks;
  }

  public class Claim {
    public Boolean due = false;
    public String email;
    public ShopDtos.OrderDto shopOrder;
  }

  /** Marks the order's current status as notified, unless it already was. */
  public static Claim claim(Id orderId) {
    Claim result = new Claim();
    List<Shop_Order__c> orders = [
      SELECT Id, Status__c, Notified_Status__c, Wallet__c, Wallet__r.Email__c
      FROM Shop_Order__c
      WHERE Id = :orderId
      WITH SYSTEM_MODE
      FOR UPDATE
    ];
    if (
      orders.isEmpty() ||
      !new Set<String>{ 'Delivered', 'Cancelled' }.contains(orders[0].Status__c) ||
      orders[0].Notified_Status__c == orders[0].Status__c
    ) {
      return result;
    }
    update as system new Shop_Order__c(Id = orderId, Notified_Status__c = orders[0].Status__c);
    result.due = true;
    result.email = orders[0].Wallet__r.Email__c;
    result.shopOrder = OrderService.getOrder(orders[0].Wallet__c, orderId);
    return result;
  }

  /** Makes the notice due again after the storefront failed to send it. */
  public static void release(Id orderId) {
    update as system new Shop_Order__c(Id = orderId, Notified_Status__c = null);
  }
}
