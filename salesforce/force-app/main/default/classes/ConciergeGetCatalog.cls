/**
 * Concierge action: what the shop sells, the tasks the visitor can still earn points with, and
 * their balance. The wallet comes from the chat key (optional: without it the
 * action answers for a signed-out visitor).
 */
public without sharing class ConciergeGetCatalog {
  public class Input {
    @InvocableVariable(
      label='Session key'
      description='The chatKey from the current message.'
      required=false
    )
    public String sessionKey;
  }

  public class Output {
    @InvocableVariable(
      label='Offerings'
      description='One line per offering: slug, name, points and delivery promise.'
    )
    public String offerings;
    @InvocableVariable(
      label='Tasks left'
      description='Tasks the visitor can still complete, with points.'
    )
    public String tasksLeft;
    @InvocableVariable(
      label='Balance'
      description='The visitor\'s points balance (0 when not signed in).'
    )
    public Integer balance;
  }

  @InvocableMethod(
    label='Concierge: Get catalogue'
    description='Returns the offerings (with slugs for ordering), the tasks the visitor can still complete, and their balance.'
  )
  public static List<Output> run(List<Input> inputs) {
    ShopDtos.CatalogDto catalog = CatalogService.getCatalog();
    String offerings = describeOfferings(catalog.offerings);
    List<Output> results = new List<Output>();
    for (Input input : inputs) {
      Output output = new Output();
      output.offerings = offerings;
      output.balance = 0;
      Map<String, Integer> taskCounts = new Map<String, Integer>();
      Id walletId = ConciergeService.walletFor(input.sessionKey);
      if (walletId != null) {
        try {
          ShopDtos.WalletDto wallet = WalletService.getWallet(walletId);
          output.balance = wallet.balance;
          taskCounts = wallet.taskCounts;
        } catch (Exception e) {
          output.balance = 0;
        }
      }
      output.tasksLeft = describeTasksLeft(catalog.tasks, taskCounts);
      results.add(output);
    }
    return results;
  }

  /** One line per offering, with the slug the order action needs. */
  private static String describeOfferings(List<ShopDtos.OfferingDto> offerings) {
    List<String> lines = new List<String>();
    for (ShopDtos.OfferingDto o : offerings) {
      lines.add(
        'slug=' + o.slug + ' | ' + o.name + ' | ' + o.pointsPrice + ' points | ' + o.deliveryPromise
      );
    }
    return String.join(lines, '\n');
  }

  /** Tasks the visitor can still do themselves; sign-up and reviews happen on their own. */
  private static String describeTasksLeft(
    List<ShopDtos.TaskDto> tasks,
    Map<String, Integer> taskCounts
  ) {
    List<String> lines = new List<String>();
    for (ShopDtos.TaskDto t : tasks) {
      Integer count = taskCounts.containsKey(t.key) ? taskCounts.get(t.key) : 0;
      if (count < t.maxPerWallet && t.verification != 'System' && t.verification != 'Review') {
        lines.add(t.name + ' (+' + t.points + ' points)');
      }
    }
    return lines.isEmpty() ? 'All tasks done.' : String.join(lines, '\n');
  }
}
