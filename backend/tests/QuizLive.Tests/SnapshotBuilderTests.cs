using System.Text.Json;
using System.Text.Json.Serialization;
using QuizLive.Api.Domain;
using QuizLive.Api.Dtos;
using QuizLive.Api.Services;

namespace QuizLive.Tests;

/// <summary>Criterio di accettazione 2: nessun payload pubblico contiene CorrectLabel prima del reveal.</summary>
public class SnapshotBuilderTests
{
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter() }
    };

    private static (StateData Data, Guid TeamId) Make(GamePhase phase, bool graded)
    {
        var session = new QuizSession { Phase = phase, Seq = 7, Name = "Test" };
        var q = new Question
        {
            QuizSessionId = session.Id, OrderIndex = 1, Text = "Domanda?", CorrectLabel = 'C', Explanation = "perché sì",
            Options = new List<Option>
            {
                new() { Label = 'A', Text = "a" }, new() { Label = 'B', Text = "b" },
                new() { Label = 'C', Text = "c" }, new() { Label = 'D', Text = "d" }
            }
        };
        session.CurrentQuestionId = q.Id;
        var team = new Team { QuizSessionId = session.Id, Nickname = "Tavolo1", TableNumber = 1 };
        var other = new Team { QuizSessionId = session.Id, Nickname = "Tavolo2", TableNumber = 2 };
        var answers = new List<Answer>
        {
            new() { TeamId = team.Id, QuestionId = q.Id, SelectedLabel = 'C', IsCorrect = graded ? true : null, PointsAwarded = graded ? 100 : 0 },
            new() { TeamId = other.Id, QuestionId = q.Id, SelectedLabel = 'A', IsCorrect = graded ? false : null }
        };
        var data = new StateData
        {
            Session = session, Teams = { team, other }, Current = q, CurrentAnswers = answers, TotalQuestions = 3,
            Scores = graded ? new() { [team.Id] = 100 } : new()
        };
        return (data, team.Id);
    }

    [Theory]
    [InlineData(GamePhase.QuestionShown)]
    [InlineData(GamePhase.AnswersOpen)]
    [InlineData(GamePhase.AnswersClosed)]
    public void No_correct_label_before_reveal(GamePhase phase)
    {
        var (d, teamId) = Make(phase, graded: false);

        var display = JsonSerializer.Serialize(SnapshotBuilder.Display(d), Json);
        Assert.DoesNotContain("correctLabel", display, StringComparison.OrdinalIgnoreCase);
        Assert.Null(SnapshotBuilder.Display(d).Reveal);

        var player = SnapshotBuilder.Player(d, teamId);
        Assert.Null(player.CorrectLabel);
        Assert.Null(player.IsCorrect);
        Assert.Equal('C', player.MyAnswer);
    }

    [Fact]
    public void Correct_label_appears_on_reveal()
    {
        var (d, teamId) = Make(GamePhase.AnswerRevealed, graded: true);
        var display = SnapshotBuilder.Display(d);
        Assert.Equal('C', display.Reveal!.CorrectLabel);
        Assert.Equal(1, display.Reveal.VotesByLabel['C']);
        Assert.Equal(1, display.Reveal.VotesByLabel['A']);
        var player = SnapshotBuilder.Player(d, teamId);
        Assert.Equal('C', player.CorrectLabel);
        Assert.True(player.IsCorrect);
        Assert.Equal(100, player.Score);
        Assert.Equal(1, player.Rank);
    }

    [Fact]
    public void Phone_state_has_no_question_text()
    {
        var (d, teamId) = Make(GamePhase.AnswersOpen, graded: false);
        var json = JsonSerializer.Serialize(SnapshotBuilder.Player(d, teamId), Json);
        Assert.DoesNotContain("Domanda?", json);
    }

    [Fact]
    public void Leaderboard_shown_only_in_lobby_leaderboard_finished_for_display()
    {
        Assert.Null(SnapshotBuilder.Display(Make(GamePhase.AnswersOpen, false).Data).Leaderboard);
        Assert.NotNull(SnapshotBuilder.Display(Make(GamePhase.Leaderboard, true).Data).Leaderboard);
        Assert.NotNull(SnapshotBuilder.Display(Make(GamePhase.Finished, true).Data).Leaderboard);
    }

    [Fact]
    public void Deactivated_team_is_excluded_from_leaderboard()
    {
        var (d, _) = Make(GamePhase.Leaderboard, true);
        d.Teams[1].IsActive = false;
        Assert.Single(SnapshotBuilder.Leaderboard(d));
    }

    // ---------- fase CorrectTables ----------

    [Fact]
    public void CorrectTables_lists_only_correct_active_teams_with_three_fields()
    {
        var (d, _) = Make(GamePhase.CorrectTables, graded: true);        // Tavolo1 corretto, Tavolo2 sbagliato
        d.Teams[0].SpokespersonName = "Mario Rossi";

        var list = SnapshotBuilder.Display(d).CorrectTables!;
        var only = Assert.Single(list);
        Assert.Equal(new CorrectTableDto(1, "Tavolo1", "Mario Rossi"), only);

        // nessun punteggio o risposta nel payload dei tavoli
        var json = JsonSerializer.Serialize(list, Json);
        Assert.DoesNotContain("score", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("selectedLabel", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void CorrectTables_is_empty_when_nobody_is_correct_and_excludes_inactive_and_unanswered()
    {
        var (d, _) = Make(GamePhase.CorrectTables, graded: true);
        d.CurrentAnswers[0].IsCorrect = false;
        Assert.Empty(SnapshotBuilder.Display(d).CorrectTables!);

        d.CurrentAnswers[0].IsCorrect = true;
        d.Teams[0].IsActive = false;
        Assert.Empty(SnapshotBuilder.Display(d).CorrectTables!);

        d.Teams[0].IsActive = true;
        d.CurrentAnswers.Clear();                                         // nessuna risposta
        Assert.Empty(SnapshotBuilder.Display(d).CorrectTables!);
    }

    [Fact]
    public void CorrectTables_are_sorted_by_table_number_and_each_team_appears_once()
    {
        var (d, _) = Make(GamePhase.CorrectTables, graded: true);
        var q = d.Current!;
        foreach (var (nick, table) in new[] { ("Z", 12), ("Y", 3), ("X", 30) })
        {
            var t = new Team { QuizSessionId = d.Session.Id, Nickname = nick, TableNumber = table, SpokespersonName = "Nome Cognome" };
            d.Teams.Add(t);
            d.CurrentAnswers.Add(new Answer { TeamId = t.Id, QuestionId = q.Id, SelectedLabel = 'C', IsCorrect = true, PointsAwarded = 100 });
        }
        d.CurrentAnswers[1].IsCorrect = true;                             // anche "Tavolo2" corretto: 5 tavoli

        var numbers = SnapshotBuilder.Display(d).CorrectTables!.Select(t => t.TableNumber).ToArray();
        Assert.Equal(new[] { 1, 2, 3, 12, 30 }, numbers);
        Assert.Equal(numbers.Distinct().Count(), numbers.Length);
    }

    [Theory]
    [InlineData(GamePhase.AnswerRevealed)]
    [InlineData(GamePhase.Leaderboard)]
    [InlineData(GamePhase.Lobby)]
    public void CorrectTables_only_in_its_own_phase(GamePhase phase)
        => Assert.Null(SnapshotBuilder.Display(Make(phase, true).Data).CorrectTables);

    [Fact]
    public void Display_in_CorrectTables_does_not_leak_correct_label_and_shows_no_question()
    {
        var (d, _) = Make(GamePhase.CorrectTables, graded: true);
        var game = SnapshotBuilder.Display(d);
        Assert.Equal(GamePhase.CorrectTables, game.Phase);
        Assert.Null(game.Question);
        Assert.Null(game.Reveal);
        Assert.DoesNotContain("correctLabel", JsonSerializer.Serialize(game, Json), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Phone_state_is_identical_in_CorrectTables_and_AnswerRevealed()
    {
        var (d, teamId) = Make(GamePhase.AnswerRevealed, graded: true);
        var revealed = SnapshotBuilder.Player(d, teamId);

        d.Session.Phase = GamePhase.CorrectTables;
        var tables = SnapshotBuilder.Player(d, teamId);

        Assert.Equal(GamePhase.AnswerRevealed, tables.Phase);   // il telefono non vede mai la nuova fase
        Assert.Equal(revealed, tables);                          // stesso risultato (corretta/sbagliata, punti, posizione)
        Assert.True(tables.IsCorrect);
        Assert.Equal('C', tables.CorrectLabel);
    }

    [Fact]
    public void Admin_keeps_answer_count_and_selected_letters_in_CorrectTables()
    {
        var (d, _) = Make(GamePhase.CorrectTables, graded: true);
        var admin = SnapshotBuilder.Admin(d);
        Assert.Equal(2, admin.Game.AnsweredCount);
        Assert.Equal('C', admin.Teams.First(t => t.TableNumber == 1).SelectedLabel);
        Assert.Single(admin.Game.CorrectTables!);
    }
}
