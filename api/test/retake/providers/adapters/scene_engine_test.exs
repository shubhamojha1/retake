defmodule Retake.Providers.Adapters.SceneEngineTest do
  @moduledoc "Runs the real scene engine (Node and Chromium, no network). It does not run as root."
  use ExUnit.Case, async: false

  alias Retake.Providers.Adapters.SceneEngine
  alias Retake.Providers.Provider

  @moduletag :tmp_dir
  @moduletag timeout: 120_000

  @provider %Provider{
    name: "engine",
    capability: :motion,
    adapter: "scene_engine",
    options: %{"quality" => "draft"}
  }
  @request %{
    "template" => "statement",
    "values" => %{"text" => "It works"},
    "format" => "horizontal",
    "duration_ms" => 1000,
    "words" => []
  }

  test "the graphics card is a part of the request, the number of jobs is not" do
    provider = %{@provider | options: Map.merge(@provider.options, %{"gpu" => true, "jobs" => 4})}
    plain = SceneEngine.normalize_request(@provider, @request)

    assert SceneEngine.normalize_request(provider, @request) == Map.put(plain, "gpu", true)
  end

  test "normalize_request/2 adds the settings and the engine's hash, and is stable" do
    once = SceneEngine.normalize_request(@provider, @request)
    assert %{"quality" => "draft", "fps" => 30, "engine" => <<_::binary-size(16)>>} = once
    assert SceneEngine.normalize_request(@provider, once) == once
  end

  test "draws a clip with the length of the scene", %{tmp_dir: dir} do
    request = SceneEngine.normalize_request(@provider, @request)

    assert {:ok, {:binary, bytes, "mp4"}, %{cost_usd: +0.0, units: %{"frames" => 30}}} =
             SceneEngine.call(@provider, nil, request)

    path = Path.join(dir, "clip.mp4")
    File.write!(path, bytes)

    {out, 0} =
      System.cmd(
        "ffprobe",
        ~w(-v error -count_frames -show_entries stream=width,height,nb_read_frames -of csv=p=0) ++
          [path]
      )

    assert String.trim(out) == "960,540,30"
  end

  test "an engine error is the engine's own message" do
    request = SceneEngine.normalize_request(@provider, %{@request | "template" => "no-such"})
    assert {:error, {:engine, message}} = SceneEngine.call(@provider, nil, request)
    assert message =~ "no such shot"
  end

  test "a scene that takes too long is stopped" do
    provider = put_in(@provider.options["timeout_ms"], 1000)
    request = SceneEngine.normalize_request(provider, %{@request | "duration_ms" => 20_000})

    assert {:error, {:engine, "the scene was not drawn in 1 s"}} =
             SceneEngine.call(provider, nil, request)
  end
end
