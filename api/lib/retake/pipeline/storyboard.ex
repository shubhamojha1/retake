defmodule Retake.Pipeline.Storyboard do
  @moduledoc """
  Between the script and the scenes of an animated video: the LLM selects a template for each scene
  and writes its values (`Retake.Pipeline.Templates`). It sees the whole script in one call, so the
  scenes can differ from each other and still use the same names for the same things.

  Every scene is checked against the schema of its template. A reply with errors is refused, never
  cached, and the model is asked again with the errors, up to `:max_attempts` times (default 3).
  Then the good scenes of the last reply are used, and a scene that is still wrong becomes a
  `statement` with the scene's own words, with a warning.

  Figures are the risk of a picture that a model writes. A number that is on the screen but not in
  the brief gives a warning, so a person can check it.
  """

  alias Retake.Pipeline.{Reply, Templates}
  alias Retake.Providers.Client

  @max_attempts 3

  @doc """
  Adds a `:design` (`%{"template" => name, "values" => map}`) to each scene of `script`, and any
  warnings to its `warnings`. Returns the script, or the provider error when no reply came.
  """
  @spec generate(Client.t(), map(), map(), keyword()) :: {:ok, map()} | {:error, term()}
  def generate(%Client{} = client, script, brief, opts \\ []) do
    max = Keyword.get(opts, :max_attempts, @max_attempts)
    attempt(client, script, brief, messages(script, brief), [], 1, max)
  end

  defp attempt(client, script, brief, messages, feedback, n, max) do
    request = %{
      "messages" => messages ++ feedback,
      "response_schema" => %{"name" => "storyboard", "schema" => schema()}
    }

    count = length(script.scenes)

    case Client.call(client, :llm, request, validate: &validate(&1, count)) do
      {:ok, entry, _outcome} ->
        {:json, %{"content" => text}} = entry.result
        {:ok, designs} = parse(text, count)
        {:ok, finish(script, brief, designs)}

      {:error, {:all_providers_failed, attempts} = reason} ->
        case Reply.rejected(attempts) do
          [] ->
            {:error, reason}

          errors when n < max ->
            feedback = [Reply.feedback(errors)]
            attempt(client, script, brief, messages, feedback, n + 1, max)

          _errors ->
            {:ok, finish(script, brief, salvage(attempts, count))}
        end

      {:error, reason} ->
        {:error, reason}
    end
  end

  # --- reading a reply -------------------------------------------------------------------------

  defp validate({:json, %{"content" => text}}, count) do
    case parse(text, count) do
      {:ok, _designs} -> :ok
      {:error, errors} -> {:error, %{errors: errors, reply: text}}
    end
  end

  defp validate(_other, _count), do: {:error, %{errors: ["the reply had no text"], reply: ""}}

  defp parse(text, count) do
    with {:ok, scenes} <- scenes(text) do
      results = Enum.map(scenes, &design/1)

      errors =
        if(length(scenes) == count,
          do: [],
          else: ["the reply has #{length(scenes)} scenes: it must have #{count}, one for each"]
        ) ++
          for {{:error, errors}, i} <- Enum.with_index(results, 1),
              error <- errors,
              do: "scene #{i}: #{error}"

      if errors == [],
        do: {:ok, Enum.map(results, fn {:ok, design} -> design end)},
        else: {:error, errors}
    end
  end

  defp scenes(text) do
    case Reply.decode(text) do
      {:ok, %{"scenes" => scenes}} when is_list(scenes) -> {:ok, scenes}
      {:ok, _other} -> {:error, ["the reply must be an object with a list called scenes"]}
      {:error, errors} -> {:error, errors}
    end
  end

  defp design(%{"template" => template, "values" => values}) do
    values = tidy(values)

    with :ok <- Templates.validate(template, values),
         do: {:ok, %{"template" => template, "values" => values}}
  end

  defp design(_other), do: {:error, ["must have a template and values"]}

  # Models write null or "" for a value they leave out.
  defp tidy(map) when is_map(map) do
    for {key, value} <- map, value = tidy(value), value != "", into: %{}, do: {key, value}
  end

  defp tidy(list) when is_list(list), do: Enum.map(list, &tidy/1)
  defp tidy(text) when is_binary(text), do: String.trim(text)
  defp tidy(other), do: other

  # The last reply had errors: its good scenes, and nil for the others.
  defp salvage(attempts, count) do
    texts = for %{reason: {:invalid_result, %{reply: text}}} <- attempts, do: text

    designs =
      with [_ | _] <- texts,
           {:ok, scenes} <- scenes(List.last(texts)),
           ^count <- length(scenes) do
        Enum.map(scenes, fn scene ->
          case design(scene) do
            {:ok, design} -> design
            {:error, _} -> nil
          end
        end)
      else
        _ -> []
      end

    if designs == [], do: List.duplicate(nil, count), else: designs
  end

  # --- the result ------------------------------------------------------------------------------

  defp finish(script, brief, designs) do
    numbered = script.scenes |> Enum.zip(designs) |> Enum.with_index(1)

    scenes =
      Enum.map(numbered, fn {{scene, design}, _n} ->
        Map.put(scene, :design, design || plain(scene))
      end)

    warnings =
      Enum.flat_map(numbered, fn
        {{_scene, nil}, n} -> ["scene #{n}: no usable animation was planned; it shows text only"]
        {{_scene, design}, n} -> figures(design, brief, n)
      end)

    %{script | scenes: link(scenes), warnings: script.warnings ++ warnings}
  end

  # Two diagrams that follow each other and share two or more parts are one picture that changes:
  # each gets the other's parts, so they stay in place at the cut. The spec does not need this
  # (it follows from the scenes), so it is next to the values and not in them.
  defp link(scenes) do
    none = [nil]

    [none ++ scenes, scenes, tl(scenes) ++ none]
    |> Enum.zip()
    |> Enum.map(fn {before, scene, later} ->
      links =
        for {key, other} <- [{"previous", before}, {"next", later}],
            other && shared?(scene.design, other.design),
            into: %{},
            do: {key, Map.take(other.design["values"], ["nodes", "edges"])}

      Map.put(scene, :links, links)
    end)
  end

  defp shared?(%{"template" => "diagram"} = a, %{"template" => "diagram"} = b) do
    ids = fn design -> MapSet.new(design["values"]["nodes"], & &1["id"]) end
    MapSet.size(MapSet.intersection(ids.(a), ids.(b))) >= 2
  end

  defp shared?(_a, _b), do: false

  defp plain(scene) do
    text = scene.on_screen_text || hd(Regex.split(~r/(?<=[.!?])\s/u, scene.narration))
    %{"template" => "statement", "values" => %{"text" => shorten(text, 110)}}
  end

  defp shorten(text, max) do
    if String.length(text) <= max,
      do: text,
      else: (text |> String.slice(0, max - 1) |> String.replace(~r/\s+\S*\z/u, "")) <> "…"
  end

  defp figures(%{"template" => template, "values" => values}, brief, n)
       when template in ["big-number", "bars", "timeline"] do
    known = numbers(brief.prompt)

    case values
         |> shown()
         |> Enum.flat_map(&numbers/1)
         |> Enum.uniq()
         |> Enum.reject(&(&1 in known)) do
      [] -> []
      new -> ["scene #{n} shows #{Enum.join(new, ", ")}, which is not in the topic: check it"]
    end
  end

  defp figures(_design, _brief, _n), do: []

  # A reference such as a report number is not a figure.
  defp shown(map) when is_map(map),
    do: map |> Map.drop(["source"]) |> Map.values() |> Enum.flat_map(&shown/1)

  defp shown(list) when is_list(list), do: Enum.flat_map(list, &shown/1)
  defp shown(number) when is_float(number) and trunc(number) == number, do: ["#{trunc(number)}"]
  defp shown(number) when is_number(number), do: ["#{number}"]
  defp shown(text) when is_binary(text), do: [text]
  defp shown(_other), do: []

  defp numbers(text) do
    text = String.replace(text, ~r/(?<=\d),(?=\d{3})/, "")
    ~r/\d+(?:[.:]\d+)*/ |> Regex.scan(text) |> List.flatten()
  end

  # --- the request -----------------------------------------------------------------------------

  defp schema do
    %{
      "type" => "object",
      "required" => ["scenes"],
      "properties" => %{
        "scenes" => %{
          "type" => "array",
          "items" => %{
            "type" => "object",
            "required" => ["template", "values"],
            "properties" => %{
              "template" => %{"type" => "string", "enum" => Templates.names()},
              "values" => %{"type" => "object"}
            }
          }
        }
      }
    }
  end

  defp messages(script, brief) do
    system = """
    You design the pictures of an animated explainer video. For each scene of the script, select \
    one template and write its values. The picture must show the idea of the narration: it does not \
    repeat the narration word for word.

    Reply with ONLY a JSON object, no markdown and no commentary, shaped like this:
    {"scenes": [{"template": "...", "values": {...}}]}
    with exactly #{length(script.scenes)} scenes, in the order of the script.

    Rules:
    - Use diagram for how something works, connects or fails. Tell a failure with a change: "before" \
    is the start of the scene, "state" and "flow" are the end, and "change_on" is copied from the \
    narration of that scene.
    - When the same system is in more than one scene, use the same nodes with the same ids and labels.
    - Do not use the same template in two scenes that follow each other, except diagram.
    - Use statement for the first scene and the last scene, and for a turning point. Not more.
    - Facts: a number, time or name on the screen must be in the topic. Do not invent one. If there is \
    no figure for a template, use a different template.
    - Write short labels. Use the words of the narration for list items, events and nodes, in the \
    order in which the narrator says them: each one appears when it is said.
    - "tone" has a meaning: good is correct, warn is attention, bad is failure. Leave it out when \
    nothing is good or bad.
    - No markdown, no emojis and no line breaks in the values. Write in the language "#{brief.language}".

    # Templates

    A "?" after a name: optional. Leave it out, do not write null.

    #{Templates.reference()}
    """

    scenes =
      script.scenes
      |> Enum.with_index(1)
      |> Enum.map_join("\n", fn {scene, n} -> "#{n}. #{scene.narration}" end)

    user = "Topic: #{String.trim(brief.prompt)}\n\nTitle: #{script.title}\n\nScript:\n#{scenes}"

    [
      %{"role" => "system", "content" => String.trim_trailing(system)},
      %{"role" => "user", "content" => user}
    ]
  end
end
