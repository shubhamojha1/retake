defmodule Retake.Pipeline.Reply do
  @moduledoc """
  What the steps that ask an LLM for JSON share: reading a reply leniently, saying what is wrong
  with it, and the message that asks for a corrected one.
  """

  # The errors of every reply a provider returned but we refused. Failures of other
  # kinds (network, rate limit, missing key) are not the model's fault: no retry.
  @spec rejected([map()]) :: [String.t()]
  def rejected(attempts) do
    attempts
    |> Enum.flat_map(fn
      %{reason: {:invalid_result, %{errors: errors}}} -> errors
      _other -> []
    end)
    |> Enum.uniq()
  end

  @spec feedback([String.t()]) :: map()
  def feedback(errors) do
    list = Enum.map_join(errors, "\n", &"- #{&1}")

    %{
      "role" => "user",
      "content" =>
        "Your previous reply was rejected:\n#{list}\n" <>
          "Reply again with ONLY the corrected JSON object, nothing else."
    }
  end

  @doc "The JSON object in a reply. Models sometimes add a ```json fence or a sentence before it."
  @spec decode(String.t()) :: {:ok, map()} | {:error, [String.t()]}
  def decode(text) do
    candidates = [String.trim(text), unfence(text), between_braces(text)]

    Enum.find_value(
      candidates,
      {:error, ["the reply is not valid JSON: reply with one JSON object only"]},
      fn candidate ->
        with true <- is_binary(candidate),
             {:ok, %{} = data} <- Jason.decode(candidate) do
          {:ok, data}
        else
          _ -> nil
        end
      end
    )
  end

  defp unfence(text) do
    case Regex.run(~r/```(?:json)?\s*(.*?)\s*```/s, text) do
      [_, inner] -> inner
      nil -> nil
    end
  end

  defp between_braces(text) do
    with [first | _] <- :binary.matches(text, "{"),
         [_ | _] = closes <- :binary.matches(text, "}"),
         {start, _} = first,
         {close, _} = List.last(closes),
         true <- close > start do
      binary_part(text, start, close - start + 1)
    else
      _ -> nil
    end
  end

  @doc "A `JSV` error as one line for each problem."
  @spec schema_errors(term()) :: [String.t()]
  def schema_errors(error) do
    %{details: units} = JSV.normalize_error(error, min_error_level: 10)

    errors =
      for %{instanceLocation: location, errors: errors} <- units,
          %{message: message} <- errors do
        "#{where(location)}: #{message}"
      end

    if errors == [], do: ["the reply does not match the schema"], else: errors
  end

  defp where("#"), do: "at the top level"
  defp where("#" <> pointer), do: "at #{pointer}"
end
