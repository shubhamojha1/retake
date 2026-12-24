defmodule Retake.Pipeline do
  @moduledoc """
  The whole pipeline: a brief in, a finished video out.

      brief --script--> scenes --(visual + voice, per scene, in parallel)--> assemble --> render

  With a `motion` provider in the profile, the scenes are animated:

      brief --script--> storyboard --(voice --> animation, scenes in parallel)--> assemble --> render

    1. `Retake.Pipeline.Script`: the LLM writes the title and the scenes;
    2. `Retake.Pipeline.Storyboard` (animated videos): the LLM selects a template and its values
       for each scene;
    3. for each scene, in parallel (up to `:concurrency` scenes at once, and the visual and the
       voice step of one scene side by side): `Retake.Pipeline.Visuals` makes or finds the
       picture (a generated image, else stock footage), `Retake.Pipeline.Voice` makes the
       narration with its word timings. An animated scene has its voice first: the clip is as long
       as the narration, and its parts appear when the voice says them;
    4. `Retake.Pipeline.Assemble` joins everything into a spec and validates it;
    5. `Retake.Render` renders the spec to an MP4 in a separate process.

  Steps talk to providers only through the `Retake.Providers.Client` you pass in, so the
  profile decides which services answer, and everything is cached.

  ## Events

  `:on_event` is called with a map for each thing that happens, from whichever process it
  happens in (so it must be safe to call concurrently):

      %{step: :script | :storyboard | :visual | :voice | :assemble | :render | :brief,
        scene: 1..n | nil,
        status: :started | :done | :failed | :progress,
        ...}

  `:done` events carry a little detail (the number of scenes, the title and an `outline` of
  narration and footage search for each scene; the kind of picture found and whether it was
  generated or stock; the voice-over length);
  `:failed` carries `reason`; render `:progress` carries `done` and `total` (frames).

  ## Failures

  The first failure ends the run: `{:error, %{step: :visual, scene: 3, reason: ...}}`, so a
  failed video says which step of which scene broke. Nothing is rendered after a failure.
  """

  alias Retake.Pipeline.{Assemble, Script, Storyboard, Visuals, Voice}
  alias Retake.Providers
  alias Retake.Providers.Client
  alias Retake.Render

  @default_concurrency 3

  @type event :: %{
          required(:step) => atom(),
          required(:scene) => pos_integer() | nil,
          required(:status) => :started | :done | :failed | :progress,
          optional(atom()) => term()
        }
  @type failure :: %{step: atom(), scene: pos_integer() | nil, reason: term()}
  @type result :: %{id: String.t(), spec: map(), output: Path.t(), warnings: [String.t()]}

  @doc "A fresh video id: valid as a spec id and in a file name."
  @spec new_video_id() :: String.t()
  def new_video_id, do: "v-" <> (:crypto.strong_rand_bytes(5) |> Base.encode16(case: :lower))

  @doc """
  Runs the pipeline. Options:

    * `:output` (required) - where the MP4 is written
    * `:video_id` - the spec's id (default `client.video_id`, else a new one)
    * `:on_event` - see "Events"
    * `:concurrency` - scenes prepared at once (default 3)
    * `:stock`, `:voice` - options for `Stock.find/3` and `Voice.generate/3`
    * `:render_timeout`, `:renderer` - passed to `Retake.Render.run/2`
  """
  @spec run(Client.t(), map(), keyword()) :: {:ok, result()} | {:error, failure()}
  def run(%Client{} = client, brief, opts) do
    emit = Keyword.get(opts, :on_event, fn _event -> :ok end)
    id = Keyword.get(opts, :video_id) || client.video_id || new_video_id()

    animated =
      Providers.resolve(client.config, client.profile, :motion) !=
        {:error, {:capability_not_configured, :motion}}

    with {:ok, brief} <- step(:brief, nil, emit, fn -> Script.normalize_brief(brief) end),
         {:ok, script} <-
           step(
             :script,
             nil,
             emit,
             fn -> Script.generate(client, brief, animated: animated) end,
             &script_detail/1
           ),
         {:ok, script} <- storyboard(client, script, brief, animated, emit),
         {:ok, parts} <- prepare_scenes(client, script, emit, with_format(opts, brief.format)),
         {:ok, spec, assemble_warnings} <-
           step(:assemble, nil, emit, fn ->
             Assemble.build(%{id: id, brief: brief, script: script, scenes: parts})
           end),
         {:ok, rendered} <- render(client, spec, opts, emit) do
      warnings =
        script.warnings ++
          scene_warnings(parts) ++ assemble_warnings ++ rendered.warnings

      {:ok, %{id: id, spec: spec, output: rendered.path, warnings: warnings}}
    end
  end

  defp storyboard(_client, script, _brief, false, _emit), do: {:ok, script}

  defp storyboard(client, script, brief, true, emit) do
    step(
      :storyboard,
      nil,
      emit,
      fn -> Storyboard.generate(client, script, brief) end,
      fn script ->
        %{templates: Enum.map(script.scenes, & &1.design["template"])}
      end
    )
  end

  # The picture step needs to know which way the video lies.
  defp with_format(opts, format),
    do: Keyword.update(opts, :stock, [format: format], &Keyword.put(&1, :format, format))

  # --- the scenes, in parallel ---------------------------------------------------------------------

  defp prepare_scenes(client, script, emit, opts) do
    concurrency = Keyword.get(opts, :concurrency, @default_concurrency)

    script.scenes
    |> Enum.with_index(1)
    |> Task.async_stream(
      fn {scene, number} -> prepare(client, scene, number, emit, opts) end,
      max_concurrency: concurrency,
      timeout: :infinity,
      ordered: true
    )
    |> Enum.reduce_while({:ok, []}, fn
      {:ok, {:ok, part}}, {:ok, parts} ->
        {:cont, {:ok, [part | parts]}}

      {:ok, {:error, failure}}, _acc ->
        {:halt, {:error, failure}}

      {:exit, reason}, _acc ->
        {:halt, {:error, %{step: :scenes, scene: nil, reason: {:crashed, reason}}}}
    end)
    |> case do
      {:ok, parts} -> {:ok, Enum.reverse(parts)}
      {:error, failure} -> {:error, failure}
    end
  end

  # An animated scene: the voice first, because the animation follows it.
  defp prepare(client, %{design: _} = scene, number, emit, opts) do
    with {:ok, voice} <- voice_step(client, scene, number, emit, opts),
         {:ok, visual} <- visual_step(client, Map.put(scene, :voice, voice), number, emit, opts) do
      {:ok, %{visual: visual, voice: voice}}
    end
  end

  # Any other scene: its picture and its voice-over at the same time.
  defp prepare(client, scene, number, emit, opts) do
    visual = Task.async(fn -> visual_step(client, scene, number, emit, opts) end)
    voice = Task.async(fn -> voice_step(client, scene, number, emit, opts) end)

    case {Task.await(visual, :infinity), Task.await(voice, :infinity)} do
      {{:ok, visual}, {:ok, voice}} -> {:ok, %{visual: visual, voice: voice}}
      {{:error, failure}, _voice} -> {:error, failure}
      {_visual, {:error, failure}} -> {:error, failure}
    end
  end

  defp visual_step(client, scene, number, emit, opts) do
    find = fn -> Visuals.find(client, scene, Keyword.get(opts, :stock, [])) end
    step(:visual, number, emit, find, &visual_detail(&1, scene))
  end

  defp voice_step(client, scene, number, emit, opts) do
    speak = fn -> Voice.generate(client, scene, Keyword.get(opts, :voice, [])) end
    step(:voice, number, emit, speak, &voice_detail/1)
  end

  # --- one step ---------------------------------------------------------------------------------------

  # Runs `fun`, announcing the start and the end. `fun` returns {:ok, value}, {:ok, value, extra}
  # or {:error, reason}; the result is passed on, an error wrapped with the step and the scene.
  # An exception becomes a failure too, so one bad scene cannot take the whole run down.
  defp step(name, scene, emit, fun, detail \\ fn _value -> %{} end) do
    emit.(%{step: name, scene: scene, status: :started})

    result =
      try do
        fun.()
      rescue
        exception -> {:error, {:exception, Exception.message(exception)}}
      end

    case result do
      {:ok, value} = ok ->
        emit.(Map.merge(%{step: name, scene: scene, status: :done}, detail.(value)))
        ok

      {:ok, value, _extra} = ok ->
        emit.(Map.merge(%{step: name, scene: scene, status: :done}, detail.(value)))
        ok

      {:error, reason} ->
        emit.(%{step: name, scene: scene, status: :failed, reason: reason})
        {:error, %{step: name, scene: scene, reason: reason}}
    end
  end

  # The outline lets a page show the script while the footage and voices are still being made.
  defp script_detail(script) do
    %{
      scenes: length(script.scenes),
      title: script.title,
      outline:
        for(scene <- script.scenes, do: %{narration: scene.narration, query: scene.visual_query})
    }
  end

  # Credit exists only for stock, the prompt only for a generated image, the template only for an
  # animation.
  defp visual_detail(%{asset: asset, query: query, source: source, prompt: prompt}, scene) do
    %{
      kind: asset["kind"],
      source: source,
      query: query,
      credit: asset["license"]["attribution"],
      prompt: prompt,
      template: if(source == :motion, do: scene.design["template"])
    }
    |> Map.reject(fn {_key, value} -> is_nil(value) end)
  end

  defp voice_detail(%{duration_ms: duration}), do: %{duration_ms: duration}

  # --- rendering ---------------------------------------------------------------------------------------

  defp render(client, spec, opts, emit) do
    emit.(%{step: :render, scene: nil, status: :started})

    render_opts =
      [
        output: Keyword.fetch!(opts, :output),
        storage: client.storage,
        on_progress: fn done, total ->
          emit.(%{step: :render, scene: nil, status: :progress, done: done, total: total})
        end
      ] ++ render_options(opts)

    case Render.run(spec, render_opts) do
      {:ok, rendered} ->
        emit.(%{step: :render, scene: nil, status: :done, output: rendered.path})
        {:ok, rendered}

      {:error, error} ->
        emit.(%{step: :render, scene: nil, status: :failed, reason: error})
        {:error, %{step: :render, scene: nil, reason: error}}
    end
  end

  defp render_options(opts) do
    for {from, to} <- [render_timeout: :timeout, renderer: :renderer, base_dir: :base_dir],
        Keyword.has_key?(opts, from),
        do: {to, Keyword.fetch!(opts, from)}
  end

  defp scene_warnings(parts) do
    for {part, number} <- Enum.with_index(parts, 1),
        warning <- part.visual.warnings ++ part.voice.warnings,
        do: "scene #{number}: #{warning}"
  end
end
