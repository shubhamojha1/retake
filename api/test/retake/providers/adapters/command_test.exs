defmodule Retake.Providers.Adapters.CommandTest do
  @moduledoc "Runs small shell programs in the place of Claude Code or Codex. No network."
  use ExUnit.Case, async: false

  alias Retake.Providers.Adapters.Command
  alias Retake.Providers.Provider

  @request %{
    "messages" => [
      %{"role" => "system", "content" => "Reply with JSON."},
      %{"role" => "user", "content" => "Topic: it's \"tea\" & $HOME"}
    ]
  }

  defp provider(command, options \\ %{}) do
    %Provider{
      name: "cli",
      capability: :llm,
      adapter: "command",
      api_key_env: options["key_env"],
      options: Map.merge(%{"command" => command, "model" => "m1"}, options)
    }
  end

  defp sh(script), do: ["sh", "-c", script]

  test "the prompt goes to stdin, and stdout without stderr is the reply" do
    assert {:ok, {:json, %{"content" => text, "finish_reason" => "stop"}}, %{cost_usd: +0.0}} =
             Command.call(provider(sh("echo progress >&2; cat")), nil, @request)

    assert text == "Reply with JSON.\n\nTopic: it's \"tea\" & $HOME"
  end

  test "{model} is replaced, and the command is a part of the request" do
    provider = provider(["echo", "--model={model}"])
    once = Command.normalize_request(provider, @request)
    assert once["command"] == ["echo", "--model=m1"]
    assert Command.normalize_request(provider, once) == once
    assert {:ok, {:json, %{"content" => "--model=m1"}}, _} = Command.call(provider, nil, once)
  end

  test "the program sees no secret except its own key, and works in an empty folder" do
    System.put_env("RETAKE_TEST_SECRET", "hidden")
    on_exit(fn -> System.delete_env("RETAKE_TEST_SECRET") end)

    provider =
      provider(sh("echo \"[$RETAKE_TEST_SECRET][$OWN_KEY]\"; ls"), %{"key_env" => "OWN_KEY"})

    assert {:ok, {:json, %{"content" => text}}, _} = Command.call(provider, "abc", @request)
    assert text == "[][abc]\nerrors.txt\nprompt.txt"
  end

  test "a failure has the message of the program, without the key" do
    failing = provider(sh("echo 'not logged in, key abc'; exit 1"), %{"key_env" => "OWN_KEY"})
    assert {:error, {:command, message}} = Command.call(failing, "abc", @request)
    assert message == "sh stopped with status 1: not logged in, key [redacted]"

    assert {:error, {:command, message}} =
             Command.call(provider(["no-such-program"]), nil, @request)

    assert message =~ "no-such-program was not found"

    assert {:error, {:command, "true gave no reply"}} =
             Command.call(provider(["true"]), nil, @request)
  end

  test "a program that is too slow is stopped" do
    slow = provider(["sleep", "20"], %{"timeout_ms" => 1000})
    assert {:error, {:command, "sleep did not answer in 1 s"}} = Command.call(slow, nil, @request)
  end

  test "a provider without a correct command is a configuration error" do
    for command <- [nil, [], "claude -p", ["claude", 1]] do
      provider = provider(command)
      assert {:error, {:bad_provider_config, message}} = Command.call(provider, nil, @request)
      assert message =~ "needs a command"
      assert Command.normalize_request(provider, @request) == @request
    end
  end
end
