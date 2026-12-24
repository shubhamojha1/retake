defmodule Retake.Pipeline.Templates do
  @moduledoc """
  The animation templates of the scene engine, from `engine/templates/catalog.json`: for each one
  what it is for, the JSON Schema of its values, and an example. The engine uses the same file.

  `reference/0` is the description a model gets, made from the schemas, so it cannot differ from
  what `validate/2` accepts.
  """

  alias Retake.Pipeline.Reply

  @path Path.expand("../../../../engine/templates/catalog.json", __DIR__)
  @external_resource @path
  @catalog @path |> File.read!() |> Jason.decode!()
  @roots Map.new(@catalog, fn {name, %{"schema" => schema}} -> {name, JSV.build!(schema)} end)

  @spec names() :: [String.t()]
  def names, do: @catalog |> Map.keys() |> Enum.sort()

  @spec example(String.t()) :: map()
  def example(name), do: get_in(@catalog, [name, "example"])

  @doc "Checks the values for a template: their shape, and that a diagram's connections exist."
  @spec validate(term(), term()) :: :ok | {:error, [String.t()]}
  def validate(name, values) when is_map_key(@roots, name) do
    case JSV.validate(values, @roots[name], cast: false) do
      {:ok, _} -> rules(name, values)
      {:error, error} -> {:error, Reply.schema_errors(error)}
    end
  end

  def validate(name, _values),
    do: {:error, ["unknown template #{inspect(name)}: use one of #{Enum.join(names(), ", ")}"]}

  defp rules("diagram", %{"nodes" => nodes, "edges" => edges}) do
    ids = Enum.map(nodes, & &1["id"])

    unknown =
      for edge <- edges, side <- ["from", "to"], edge[side] not in ids, uniq: true do
        "an edge names the node #{inspect(edge[side])}, which is not in nodes"
      end

    twice = if ids == Enum.uniq(ids), do: [], else: ["two nodes have the same id"]
    if unknown ++ twice == [], do: :ok, else: {:error, unknown ++ twice}
  end

  defp rules(_name, _values), do: :ok

  @doc "The templates as text for a model: use, values and one example of each."
  @spec reference() :: String.t()
  def reference do
    Enum.map_join(names(), "\n\n", fn name ->
      %{"use" => use, "schema" => schema, "example" => example} = @catalog[name]

      """
      ## #{name}
      #{use}
      values: #{shape(schema)}
      example: #{Jason.encode!(example)}\
      """
    end)
  end

  # A schema in short: `{title: text (at most 60), items: [2 to 5 of {..}], tone?: "good" | "bad"}`.
  defp shape(%{"type" => "object", "properties" => properties, "required" => required}) do
    {needed, optional} = Enum.split_with(properties, fn {key, _} -> key in required end)

    fields =
      Enum.map(needed, fn {key, value} -> "#{key}: #{shape(value)}" end) ++
        Enum.map(optional, fn {key, value} -> "#{key}?: #{shape(value)}" end)

    "{#{Enum.join(fields, ", ")}}"
  end

  defp shape(%{"type" => "array", "items" => items, "minItems" => low, "maxItems" => high}),
    do: "[#{low} to #{high} of #{shape(items)}]"

  defp shape(%{"enum" => values} = schema),
    do: Enum.map_join(values, " | ", &inspect/1) <> note(schema)

  defp shape(%{"type" => "string", "maxLength" => length} = schema),
    do: "text (at most #{length} characters)" <> note(schema)

  defp shape(%{"type" => "string"} = schema), do: "short id" <> note(schema)
  defp shape(%{"type" => "number"} = schema), do: "number" <> note(schema)

  defp note(%{"description" => text}), do: " /* #{text} */"
  defp note(_schema), do: ""
end
