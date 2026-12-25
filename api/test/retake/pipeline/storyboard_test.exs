defmodule Retake.Pipeline.StoryboardTest do
  use ExUnit.Case, async: true

  alias Retake.Pipeline.{Storyboard, Templates}
  alias Retake.Providers.{Client, Config, Usage}
  alias Retake.Storage.Local

  @moduletag :tmp_dir

  @config """
  [retake]
  default_profile = "dev"

  [profiles.dev]
  llm = { use = "writer", fallbacks = [] }
  tts = { use = "writer", fallbacks = [] }
  stt = { use = "writer", fallbacks = [] }
  stock = { use = "writer", fallbacks = [] }
  music = { use = "writer", fallbacks = [] }

  [providers.writer]
  capability = "any"
  adapter = "fake"
  """

  @brief %{prompt: "The outage began at 10:55 and hit 1,200 servers.", language: "en"}
  @script %{
    title: "The outage",
    warnings: ["earlier"],
    scenes: [
      %{narration: "It began at 10:55. Nobody knew why.", on_screen_text: nil},
      %{narration: "Then it spread.", on_screen_text: "It spread"}
    ]
  }
  @statement %{"template" => "statement", "values" => %{"text" => "It began"}}

  setup %{tmp_dir: dir} do
    {:ok, config} = Config.parse(@config)

    %{
      client:
        Client.new(
          config: config,
          profile: "dev",
          storage: Local.new(Path.join(dir, "store")),
          cache_root: Path.join(dir, "cache"),
          usage: start_supervised!(Usage)
        )
    }
  end

  defp replies(scenes) do
    reply = %{"content" => Jason.encode!(%{"scenes" => scenes}), "finish_reason" => "stop"}
    Process.put(:fake_adapter_answers, %{"writer" => {:ok, {:json, reply}, %{cost_usd: 0.0}}})
  end

  defp requests do
    receive do
      {:adapter_called, "writer", _key, request} -> [request | requests()]
    after
      0 -> []
    end
  end

  defp number(value),
    do: %{"template" => "big-number", "values" => %{"value" => value, "label" => "servers"}}

  test "adds a design to each scene, without empty values", %{client: client} do
    empty = put_in(@statement, ["values", "detail"], " ")
    replies([empty, number(1200)])

    assert {:ok, script} = Storyboard.generate(client, @script, @brief)
    assert Enum.map(script.scenes, & &1.design) == [@statement, number(1200)]
    # 1,200 is in the topic
    assert script.warnings == ["earlier"]
    assert length(requests()) == 1
  end

  test "a figure that is not in the topic gives a warning", %{client: client} do
    replies([@statement, number(47)])
    assert {:ok, %{warnings: ["earlier", warning]}} = Storyboard.generate(client, @script, @brief)
    assert warning =~ "scene 2 shows 47"
  end

  test "asks again with the errors, then shows text for the scene that is wrong", %{
    client: client
  } do
    replies([%{"template" => "list", "values" => %{"title" => "x"}}, number(1200)])

    assert {:ok, script} = Storyboard.generate(client, @script, @brief)

    assert [%{"template" => "statement", "values" => %{"text" => "It began at 10:55."}}, good] =
             Enum.map(script.scenes, & &1.design)

    assert good == number(1200)
    assert Enum.any?(script.warnings, &(&1 =~ "scene 1: no usable animation"))

    assert [_first, second, _third] = requests()
    assert List.last(second["messages"])["content"] =~ "scene 1: "
  end

  test "a reply with too few scenes is refused", %{client: client} do
    replies([@statement])
    assert {:ok, script} = Storyboard.generate(client, @script, @brief, max_attempts: 1)
    assert Enum.all?(script.scenes, &(&1.design["template"] == "statement"))
  end

  test "diagrams that follow each other and share parts get each other's parts", %{client: client} do
    diagram = %{"template" => "diagram", "values" => Templates.example("diagram")}
    replies([diagram, diagram])
    assert {:ok, %{scenes: [first, second]}} = Storyboard.generate(client, @script, @brief)
    parts = Map.take(diagram["values"], ["nodes", "edges"])
    assert first.links == %{"next" => parts}
    assert second.links == %{"previous" => parts}
    assert first.design == diagram

    # A diagram that is alone, or next to another template, is not linked.
    replies([diagram, %{"template" => "statement", "values" => Templates.example("statement")}])
    script = %{@script | title: "Another title, so the cache does not answer"}
    assert {:ok, %{scenes: scenes}} = Storyboard.generate(client, script, @brief)
    assert Enum.map(scenes, & &1.links) == [%{}, %{}]
  end

  test "a provider that fails is an error", %{client: client} do
    Process.put(:fake_adapter_answers, %{"writer" => {:error, {:http, 503, "down"}}})

    assert {:error, {:all_providers_failed, _}} = Storyboard.generate(client, @script, @brief)
  end

  test "every template's example is valid, and the reference names every template" do
    for name <- Templates.names() do
      assert Templates.validate(name, Templates.example(name)) == :ok
      assert Templates.reference() =~ "## #{name}\n"
    end
  end

  test "a diagram's connections must exist, and unknown fields are refused" do
    diagram = Templates.example("diagram")
    wrong = put_in(diagram, ["edges", Access.at(0), "to"], "nowhere")
    assert {:error, [message]} = Templates.validate("diagram", wrong)
    assert message =~ "nowhere"
    assert {:error, _} = Templates.validate("diagram", Map.put(diagram, "colour", "red"))
    assert {:error, _} = Templates.validate("hologram", %{})
  end
end
